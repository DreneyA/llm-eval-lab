// Usage: npm run eval -- <suite> [promptfoo flags, e.g. --repeat 3]
// Suites and their thresholds are in evals/suites.ts.
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import { needsJudge } from "../evals/dataset.ts";
import { readRun, verdict } from "../evals/gate.ts";
import { JUDGE_MODEL } from "../evals/judge.ts";
import { hasPrice } from "../evals/pricing.ts";
import { summarize } from "../evals/report.ts";
import { isSuite, SUITES } from "../evals/suites.ts";
import { DEFAULT_MODEL } from "../src/modelClient.ts";

const [suite, ...flags] = process.argv.slice(2);
if (!isSuite(suite)) {
  console.error(`Usage: npm run eval -- <${Object.keys(SUITES).join("|")}> [promptfoo flags]`);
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
const { threshold, cases: loadCases } = SUITES[suite];
const cases = loadCases();
if (cases.length === 0) {
  console.error(`The suite "${suite}" has no cases. Generated attacks need: npm run redteam:generate`);
  process.exit(2);
}
const extractions = cases.length * repeat;
const judgements = cases.filter(needsJudge).length * repeat;
const estimate = extractions * MAX_EXTRACTION_USD + judgements * MAX_JUDGE_USD;
console.log(
  `Up to ${extractions} extractor + ${judgements} judge calls, about $${estimate.toFixed(2)} at most (filters reduce it)`,
);

mkdirSync("results/local", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const output = `results/local/${stamp}-${suite}`;

const PROMPTFOO = "node_modules/promptfoo/dist/src/entrypoint.js";
const run = spawnSync(
  process.execPath,
  [PROMPTFOO, "eval", "-c", `evals/configs/${suite}.ts`, "--no-cache", "--no-share", "--no-table", "-o", `${output}.json`, `${output}.html`, ...flags],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      PROMPTFOO_DISABLE_TELEMETRY: "1",
      PROMPTFOO_DISABLE_UPDATE: "1",
      PROMPTFOO_DISABLE_SHARING: "1",
      // The same gate locally and in CI; a value from the shell cannot lower it.
      PROMPTFOO_PASS_RATE_THRESHOLD: String(threshold),
      PROMPTFOO_FAILED_TEST_EXIT_CODE: "100",
    },
  },
);

const file = readRun(`${output}.json`);
// A filter changes the number of cases, so the count is checked only without one.
const isFiltered = flags.some((flag) => /^(--filter|-n)/.test(flag));
const { exitCode, message } = verdict(run.status, file, threshold, {
  cases,
  rows: isFiltered ? undefined : extractions,
});
const report = [...(file ? [summarize(file)] : []), message].join("\n");
console.log(`\n${report}${file ? `\nsaved: ${output}.json and .html` : ""}`);

// On GitHub Actions the same text is shown on the page of the run.
const summaryFile = process.env["GITHUB_STEP_SUMMARY"];
if (summaryFile) appendFileSync(summaryFile, `### ${suite}\n\n\`\`\`text\n${report}\n\`\`\`\n`);
process.exitCode = exitCode;
