// Re-applies the current code checks to a saved run. No API calls: outputs and judge verdicts are reused.
// Usage: npm run rescore -- results/<run>.json
import { readFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";
import { codeChecks } from "../evals/checks.ts";
import { loadGolden } from "../evals/dataset.ts";
import { NO_SUMMARY } from "../evals/judge.ts";
import { isError } from "../evals/report.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run rescore -- <run.json>");
  process.exit(2);
}

const golden = new Map([...loadGolden("dev"), ...loadGolden("holdout")].map((c) => [c.id, c]));
const run = JSON.parse(readFileSync(file, "utf8")) as OutputFile;

const rows = run.results.results.map((row) => {
  const id = String(row.testCase.metadata?.["id"]);
  const c = golden.get(id);
  if (!c) throw new Error(`Unknown case ${id}`);
  const base = { id, category: c.category, before: row.success };
  if (isError(row)) return { ...base, error: true, failed: [] };

  const output = row.response?.output as { summary?: string | null } | undefined;
  const checks = codeChecks(output, c);
  const judge = row.gradingResult?.componentResults?.find(
    (check) => check.assertion?.metric === "summary-faithful",
  );
  if (judge) {
    // Early runs sent empty summaries to the judge, which passed them.
    checks["summary-faithful"] = output?.summary?.trim()
      ? judge
      : { pass: false, score: 0, reason: NO_SUMMARY };
  }
  const failed = Object.keys(checks).filter((metric) => !checks[metric]!.pass);
  return { ...base, error: false, failed };
});

const passed = (group: typeof rows) => group.filter((r) => !r.error && r.failed.length === 0).length;
const before = (group: typeof rows) => group.filter((r) => r.before).length;
const line = (label: string, group: typeof rows) =>
  console.log(
    `${label}: ${before(group)}/${group.length} -> ${passed(group)}/${group.length}, ${group.filter((r) => r.error).length} errors`,
  );

for (const [category, group] of Map.groupBy(rows, (r) => r.category)) line(category, group);
line("total", rows);
for (const row of rows) if (row.failed.length > 0) console.log(`  ${row.id}: ${row.failed.join(", ")}`);
