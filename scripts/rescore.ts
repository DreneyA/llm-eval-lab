// Re-applies the current code checks to a saved run. No API calls.
// Usage: npm run rescore -- results/<run>.json
import { readFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";
import { isPass, rescore, type Rescored } from "../evals/rescore.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run rescore -- <run.json>");
  process.exit(2);
}

const rows = rescore(JSON.parse(readFileSync(file, "utf8")) as OutputFile);
const line = (label: string, group: Rescored[]) => {
  const before = group.filter((r) => r.before).length;
  const errors = group.filter((r) => r.error).length;
  console.log(
    `${label}: ${before}/${group.length} -> ${group.filter(isPass).length}/${group.length}, ${errors} errors`,
  );
};

for (const [category, group] of Map.groupBy(rows, (r) => r.category)) line(category, group);
line("total", rows);
for (const row of rows) if (row.failed.length > 0) console.log(`  ${row.id}: ${row.failed.join(", ")}`);
