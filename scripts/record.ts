// Saves a compact copy of a run for git: outputs, verdicts and costs, without promptfoo internals.
// Usage: npm run record -- results/local/<run>.json results/<name>.json
import { readFileSync, writeFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";

const [from, to] = process.argv.slice(2);
if (!from || !to) {
  console.error("Usage: npm run record -- <raw run.json> <target.json>");
  process.exit(2);
}

const run = JSON.parse(readFileSync(from, "utf8")) as OutputFile;
const compact = {
  evalId: run.evalId,
  config: { description: run.config.description },
  results: {
    timestamp: run.results.timestamp,
    stats: run.results.stats,
    results: run.results.results.map((row) => ({
      success: row.success,
      error: row.error,
      cost: row.cost,
      latencyMs: row.latencyMs,
      provider: row.provider,
      testCase: { metadata: row.testCase.metadata },
      response: { output: row.response?.output, metadata: row.response?.metadata },
      gradingResult: row.gradingResult && {
        pass: row.gradingResult.pass,
        componentResults: row.gradingResult.componentResults?.map((check) => ({
          pass: check.pass,
          reason: check.reason,
          assertion: { metric: check.assertion?.metric },
        })),
      },
    })),
  },
};
writeFileSync(to, `${JSON.stringify(compact, null, 1)}\n`);
