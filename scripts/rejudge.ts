// Judges the saved summaries again with the current judge. The extractor is not called.
// Usage: npm run rejudge -- <target.json> <run.json> [<newer run.json> ...]   (newer cases replace older ones)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";
import { loadGolden } from "../evals/dataset.ts";
import JudgeProvider, { JUDGE_VERSION } from "../evals/judge.ts";
import { rejudgeRow } from "../evals/rejudge.ts";
import { summarize } from "../evals/report.ts";

const [target, ...sources] = process.argv.slice(2);
if (!target || sources.length === 0 || existsSync(target)) {
  console.error("Usage: npm run rejudge -- <new target.json> <run.json> [...]");
  process.exit(2);
}

const golden = new Map([...loadGolden("dev"), ...loadGolden("holdout")].map((c) => [c.id, c]));
const rows = new Map<string, OutputFile["results"]["results"][number]>();
for (const path of sources) {
  const run = JSON.parse(readFileSync(path, "utf8")) as OutputFile;
  const ids = run.results.results.map((row) => String(row.testCase.metadata?.["id"]));
  if (new Set(ids).size < ids.length) throw new Error(`${path} has repeated cases: not supported`);
  run.results.results.forEach((row, i) => {
    if (!golden.has(ids[i]!)) throw new Error(`Unknown case ${ids[i]}`);
    rows.set(ids[i]!, row);
  });
}

const judge = new JudgeProvider();
const queue = [...rows];
const usage = { prompt: 0, completion: 0 };
let calls = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [id, row] = next;
      const result = await rejudgeRow(row, golden.get(id)!, judge);
      if (!result) continue;
      if (result.usage) calls += 1;
      usage.prompt += result.usage?.prompt ?? 0;
      usage.completion += result.usage?.completion ?? 0;
      if (result.before !== result.after) {
        console.log(`${id}: ${result.before} -> ${result.after}: ${result.reason}`);
      }
    }
  }),
);

const results = [...rows.values()];
const merged = {
  config: { description: `Rejudged saved outputs, judge ${JUDGE_VERSION}` },
  rejudged: { judge: JUDGE_VERSION, date: new Date().toISOString(), calls, sources },
  results: { stats: { tokenUsage: { assertions: usage } }, results },
};
writeFileSync(target, `${JSON.stringify(merged, null, 1)}\n`);
console.log(`\n${calls} judge calls\n${summarize(merged as unknown as OutputFile)}\nsaved ${target}`);
