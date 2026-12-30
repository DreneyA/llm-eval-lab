// Runs the judge on the labelled items and compares it with the human labels.
// Usage: npm run calibrate -- <verdicts.json>   (20 judge calls if the file does not exist yet)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import JudgeProvider, { JUDGE_MODEL, JUDGE_VERSION, judgePrompt } from "../evals/judge.ts";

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
  const run = { date: new Date().toISOString(), model: JUDGE_MODEL, judge: JUDGE_VERSION, costUsd, verdicts };
  writeFileSync(file, `${JSON.stringify(run, null, 1)}\n`);
}

const run = JSON.parse(readFileSync(file, "utf8")) as { costUsd: number; verdicts: Verdict[] };
const { labels } = JSON.parse(readFileSync("calibration/labels.json", "utf8")) as {
  labels: Record<string, "yes" | "no" | "?">;
};
const rows = run.verdicts.map((v) => ({ ...v, human: labels[v.n], judge: v.pass ? "yes" : "no" }));
const sure = rows.filter((r) => r.human !== "?");
const count = (human: string, judge: string) =>
  sure.filter((r) => r.human === human && r.judge === judge).length;
const [yy, yn, ny, nn] = [count("yes", "yes"), count("yes", "no"), count("no", "yes"), count("no", "no")];
const total = sure.length;
const observed = (yy + nn) / total;
const chance = ((yy + yn) * (yy + ny) + (ny + nn) * (yn + nn)) / total ** 2;

console.log(`agreement: ${yy + nn}/${total} (${(observed * 100).toFixed(0)}%), Cohen's kappa ${((observed - chance) / (1 - chance)).toFixed(2)}`);
console.log(`human yes: judge yes ${yy}, no ${yn} | human no: judge yes ${ny}, no ${nn}`);
console.log(`cost: $${run.costUsd.toFixed(4)}`);
for (const r of rows.filter((x) => x.human !== x.judge)) {
  const item = items.find((x) => x.n === r.n)!;
  console.log(`\n#${r.n} ${item.caseId} (${item.origin}) human ${r.human}, judge ${r.judge}\n  ${r.reason}`);
}
