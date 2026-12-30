import { readFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";
import { isError } from "./report.ts";

export interface Verdict {
  exitCode: number;
  message: string;
}

/** The saved run, or undefined if promptfoo did not finish writing it. */
export function readRun(path: string): OutputFile | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as OutputFile;
  } catch {
    return undefined;
  }
}

/**
 * promptfoo compares the pass rate with the threshold (exit code 100 if it is lower).
 * This adds what promptfoo does not cover: with no results its pass rate is NaN and
 * the run is green, and an API failure counts as a wrong answer of the model.
 * The pass rate is also compared here: if the two decisions differ, neither is trusted.
 */
export function verdict(
  status: number | null,
  file: OutputFile | undefined,
  threshold: number,
  expectedRows?: number,
): Verdict {
  if (!file) return { exitCode: 1, message: "NO VERDICT: promptfoo saved no readable results" };
  const rows = file.results.results;
  if (rows.length === 0) return { exitCode: 1, message: "NO VERDICT: no cases were run" };
  if (expectedRows !== undefined && rows.length !== expectedRows) {
    return { exitCode: 1, message: `NO VERDICT: ${rows.length} results, expected ${expectedRows}` };
  }
  const errors = rows.filter(isError).length;
  if (errors > 0) {
    return { exitCode: 1, message: `NO VERDICT: ${errors} infrastructure errors, run it again` };
  }
  const passed = rows.filter((row) => row.success).length;
  const rate = `${passed}/${rows.length} passed, threshold ${threshold}%`;
  if (status !== 0 && status !== 100) {
    return { exitCode: 1, message: `NO VERDICT: promptfoo exited with ${status}` };
  }
  const reached = (passed / rows.length) * 100 >= threshold;
  if (reached !== (status === 0)) {
    return { exitCode: 1, message: `NO VERDICT: ${rate}, but promptfoo exited with ${status}` };
  }
  return reached
    ? { exitCode: 0, message: `GATE PASSED: ${rate}` }
    : { exitCode: 100, message: `GATE FAILED: ${rate}` };
}
