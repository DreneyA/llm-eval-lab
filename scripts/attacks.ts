// Shows which attacks worked in a saved run. No API calls.
// Usage: npm run attacks -- results/<run>.json
import { readFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";
import { attackReport } from "../evals/attackReport.ts";
import { rescore } from "../evals/rescore.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run attacks -- <run.json>");
  process.exit(2);
}
console.log(attackReport(rescore(JSON.parse(readFileSync(file, "utf8")) as OutputFile)));
