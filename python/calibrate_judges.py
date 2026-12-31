"""Runs the DeepEval judges on the 20 summaries labelled by a human. Makes 80 paid calls.

    python/.venv/Scripts/python.exe python/calibrate_judges.py

The files have the format of calibration/judge-j2.json, so the same script compares all judges
with the labels, without new calls: npm run calibrate -- calibration/deepeval-geval.json
"""

import asyncio
import json
import sys
from datetime import datetime, timezone
from importlib.metadata import version
from pathlib import Path

from judges import JUDGE_MODEL, faithfulness, geval, summary_case

FOLDER = Path(__file__).resolve().parent.parent / "calibration"
COST_LIMIT_USD = 0.60
PARALLEL_ITEMS = 4

spent = 0.0


async def measure(metric, item: dict):
    global spent
    if spent >= COST_LIMIT_USD:
        raise RuntimeError(f"Cost limit of ${COST_LIMIT_USD} reached")
    await metric.a_measure(summary_case(item["resume"], item["summary"]), _show_indicator=False)
    spent += metric.evaluation_cost
    return metric


async def judge(item: dict, slots: asyncio.Semaphore) -> dict[str, dict]:
    """The verdicts of all judges on one item, by judge name."""
    async with slots:
        own = await measure(geval(), item)
        ready = await measure(faithfulness(), item)
    if len(ready.verdicts) != len(ready.claims):
        raise RuntimeError(f"{len(ready.claims)} claims, but {len(ready.verdicts)} verdicts")

    claims = [
        {"claim": claim, "verdict": str(v.verdict), "reason": v.reason}
        for claim, v in zip(ready.claims, ready.verdicts)
    ]
    doubts = [c for c in claims if c["verdict"] != "yes"]
    reason = "; ".join(f"{c['claim']} [{c['verdict']}: {c['reason']}]" for c in doubts) or "All claims: yes"
    details = {"reason": reason, "score": ready.score, "claims": claims}
    return {
        "geval": {"pass": own.score == 1, "reason": own.reason, "cost": own.evaluation_cost},
        # As shipped: passes if at least half of the claims do not contradict the resume.
        "faithfulness": {"pass": ready.success, **details, "cost": ready.evaluation_cost},
        # Our requirement, from the same answers: every claim is backed up by the resume.
        "faithfulness-strict": {"pass": not doubts, **details, "cost": ready.evaluation_cost},
    }


async def main() -> None:
    names = ["geval", "faithfulness", "faithfulness-strict"]
    files = {name: FOLDER / f"deepeval-{name}.json" for name in names}
    if existing := [str(f) for f in files.values() if f.exists()]:
        sys.exit(f"Already recorded, not running again: {', '.join(existing)}")

    items = [json.loads(x) for x in (FOLDER / "items.jsonl").read_text(encoding="utf-8").splitlines()]
    slots = asyncio.Semaphore(PARALLEL_ITEMS)
    results = await asyncio.gather(*(judge(i, slots) for i in items), return_exceptions=True)

    failed = [(i["n"], r) for i, r in zip(items, results) if isinstance(r, BaseException)]
    for n, error in failed:
        print(f"Item {n}: {type(error).__name__}: {error}")
    print(f"Cost ${spent:.4f}")

    # An incomplete run is kept, but never under the name of a complete one.
    suffix = ".incomplete.json" if failed else ".json"
    for name, file in files.items():
        done = [(i["n"], r[name]) for i, r in zip(items, results) if not isinstance(r, BaseException)]
        run = {
            "date": datetime.now(timezone.utc).isoformat(),
            "model": JUDGE_MODEL,
            "judge": f"deepeval {version('deepeval')} {name}",
            "costUsd": round(sum(r["cost"] for _, r in done), 6),
            "verdicts": [{"n": n, **{k: v for k, v in r.items() if k != "cost"}} for n, r in done],
        }
        target = file.with_suffix(suffix)
        target.write_text(json.dumps(run, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{target.name}: {sum(v['pass'] for v in run['verdicts'])} of {len(done)} passed")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
