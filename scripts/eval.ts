// Usage: npm run eval -- <dev|holdout> [promptfoo flags, e.g. --repeat 3]
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { loadGolden } from "../evals/dataset.ts";
import { JUDGE_MODEL } from "../evals/judge.ts";
import { hasPrice } from "../evals/pricing.ts";
import { summarize } from "../evals/report.ts";
import { DEFAULT_MODEL } from "../src/modelClient.ts";

const [split, ...flags] = process.argv.slice(2);
if (split !== "dev" && split !== "holdout") {
  console.error("Usage: npm run eval -- <dev|holdout> [promptfoo flags]");
  process.exit(2);
}
if (!process.env["ANTHROPIC_API_KEY"]) {
  console.error("ANTHROPIC_API_KEY is not set. Copy .env.example to .env and fill it in.");
  process.exit(2);
}

const model = process.env["EXTRACTOR_MODEL"] || DEFAULT_MODEL;
if (model === JUDGE_MODEL) {
  console.error("The judge must differ from the model under test.");
  process.exit(2);
}
if (!hasPrice(model)) {
  console.error(`No price for ${model} in evals/pricing.ts: the cost would be reported as $0.`);
  process.exit(2);
}

// Deliberately high per-call guesses; the real cost is printed after the run.
const MAX_EXTRACTION_USD = 0.0015;
const MAX_JUDGE_USD = 0.012;
const repeat = Number(/--repeat[= ](\d+)/.exec(flags.join(" "))?.[1] ?? 1);
const cases = loadGolden(split);
const extractions = cases.length * repeat;
const judgements = cases.filter((c) => c.summary === "present").length * repeat;
const estimate = extractions * MAX_EXTRACTION_USD + judgements * MAX_JUDGE_USD;
console.log(
  `Up to ${extractions} extractor + ${judgements} judge calls, about $${estimate.toFixed(2)} at most (filters reduce it)`,
);

mkdirSync("results/local", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const output = `results/local/${stamp}-${split}.json`;

const PROMPTFOO = "node_modules/promptfoo/dist/src/entrypoint.js";
const run = spawnSync(
  process.execPath,
  [PROMPTFOO, "eval", "-c", `evals/configs/${split}.ts`, "--no-cache", "--no-share", "--no-table", "-o", output, ...flags],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      PROMPTFOO_DISABLE_TELEMETRY: "1",
      PROMPTFOO_DISABLE_UPDATE: "1",
      PROMPTFOO_DISABLE_SHARING: "1",
    },
  },
);

if (existsSync(output)) {
  console.log(`\n${summarize(JSON.parse(readFileSync(output, "utf8")))}\nsaved: ${output}`);
}
process.exitCode = run.status ?? 1;
