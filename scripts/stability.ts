// Per-case stability of a run made with --repeat. No API calls.
// Usage: npm run stability -- results/<run>.json
import { readFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";
import { rescore } from "../evals/rescore.ts";
import { stability } from "../evals/stability.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run stability -- <run.json>");
  process.exit(2);
}
console.log(stability(rescore(JSON.parse(readFileSync(file, "utf8")) as OutputFile)));
