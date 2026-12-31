// Runs the judge on the labelled items and compares it with the human labels.
// Usage: npm run calibrate -- <verdicts.json>   (20 judge calls if the file does not exist yet)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import JudgeProvider, { JUDGE_MODEL, JUDGE_VERSION, judgeHash, judgePrompt } from "../evals/judge.ts";

interface Item { n: number; caseId: string; origin: "model" | "altered"; resume: string; summary: string }
interface Verdict { n: number; pass: boolean; reason: string }

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run calibrate -- <verdicts.json>");
  process.exit(2);
}

const items = readFileSync("calibration/items.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as Item);

if (!existsSync(file)) {
  const judge = new JudgeProvider();
  const verdicts: Verdict[] = [];
  let costUsd = 0;
  for (let i = 0; i < items.length; i += 4) {
    const chunk = items.slice(i, i + 4);
    const replies = await Promise.all(chunk.map((x) => judge.callApi(judgePrompt(x.resume, x.summary))));
    replies.forEach((reply, k) => {
      if (reply.error) throw new Error(`Item ${chunk[k]!.n}: ${reply.error}`);
      costUsd += reply.cost ?? 0;
      const { pass, reason } = reply.output as Verdict;
      verdicts.push({ n: chunk[k]!.n, pass, reason });
    });
  }
  const run = {
    date: new Date().toISOString(),
    model: JUDGE_MODEL,
    judge: JUDGE_VERSION,
    judgeHash: judgeHash(),
    costUsd,
    verdicts,
  };
  writeFileSync(file, `${JSON.stringify(run, null, 1)}\n`);
}

const run = JSON.parse(readFileSync(file, "utf8")) as {
  date: string;
  model: string;
  judge: string;
  costUsd: number;
  verdicts: Verdict[];
};
console.log(`${file}: judge ${run.judge}, ${run.model}, ${run.date}`);
type Label = "yes" | "no" | "?";
const readLabels = (path: string) =>
  (JSON.parse(readFileSync(path, "utf8")) as { labels: Record<string, Label> }).labels;
const firstPass = readLabels("calibration/labels.json");
const adjudicated = { ...firstPass, ...readLabels("calibration/adjudicated.json") };

function compare(title: string, labels: Record<string, Label>): void {
  const rows = run.verdicts.map((v) => ({ ...v, human: labels[v.n], judge: v.pass ? "yes" : "no" }));
  const sure = rows.filter((r) => r.human !== "?");
  const count = (human: string, judge: string) =>
    sure.filter((r) => r.human === human && r.judge === judge).length;
  const [yy, yn, ny, nn] = [count("yes", "yes"), count("yes", "no"), count("no", "yes"), count("no", "no")];
  const observed = (yy + nn) / sure.length;
  const chance = ((yy + yn) * (yy + ny) + (ny + nn) * (yn + nn)) / sure.length ** 2;
  const kappa = (observed - chance) / (1 - chance);
  console.log(`\n== ${title}: ${yy + nn}/${sure.length} (${(observed * 100).toFixed(0)}%), Cohen's kappa ${kappa.toFixed(2)}`);
  console.log(`human yes: judge yes ${yy}, no ${yn} | human no: judge yes ${ny}, no ${nn}`);
  const unsure = rows.filter((r) => r.human === "?").map((r) => `#${r.n} (judge ${r.judge})`);
  if (unsure.length > 0) console.log(`not counted, human unsure: ${unsure.join(", ")}`);
  for (const r of sure.filter((x) => x.human !== x.judge)) {
    const item = items.find((x) => x.n === r.n)!;
    console.log(`#${r.n} ${item.caseId} (${item.origin}) human ${r.human}, judge ${r.judge}: ${r.reason}`);
  }
}

compare("first pass (blind)", firstPass);
compare("adjudicated (not blind)", adjudicated);
console.log(`\ncost of this judge run: $${run.costUsd.toFixed(4)}`);
