import type { OutputFile } from "promptfoo";
import { isError } from "./report.ts";

export interface Verdict {
  exitCode: number;
  message: string;
}

/**
 * promptfoo compares the pass rate with the threshold (exit code 100 if it is lower).
 * This adds what promptfoo does not cover: with no results its pass rate is NaN and
 * the run is green, and an API failure counts as a wrong answer of the model.
 */
export function verdict(
  status: number | null,
  file: OutputFile | undefined,
  threshold: number,
  expectedRows?: number,
): Verdict {
  if (!file) return { exitCode: status || 1, message: "NO VERDICT: promptfoo saved no results" };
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
  if (status === 0) return { exitCode: 0, message: `GATE PASSED: ${rate}` };
  if (status === 100) return { exitCode: 100, message: `GATE FAILED: ${rate}` };
  return { exitCode: status || 1, message: `NO VERDICT: promptfoo exited with ${status}` };
}
