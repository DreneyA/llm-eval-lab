import { readFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";
import { codeChecks } from "./checks.ts";
import { needsJudge, type CheckedCase } from "./dataset.ts";
import { JUDGE_METRIC } from "./judge.ts";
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

type Row = OutputFile["results"]["results"][number];
const idOf = (row: Row) => String(row.testCase.metadata?.["id"]);

export interface Expected {
  cases: CheckedCase[];
  /** Number of results. Undefined if a filter was used. */
  rows?: number | undefined;
}

/** Cases with a check that did not run, for example a judge that was lost from the config. */
function missingChecks(rows: Row[], cases: CheckedCase[]): string[] {
  const required = new Map(
    cases.map((c) => [c.id, [...Object.keys(codeChecks({}, c)), ...(needsJudge(c) ? [JUDGE_METRIC] : [])]]),
  );
  const missing = rows.flatMap((row) => {
    const done = new Set((row.gradingResult?.componentResults ?? []).map((c) => c.assertion?.metric));
    const lost = required.get(idOf(row))?.filter((metric) => !done.has(metric)) ?? ["unknown case"];
    return lost.map((metric) => `${idOf(row)} ${metric}`);
  });
  return [...new Set(missing)];
}

/** Cases that failed every one of several runs. One run cannot tell this from a single bad answer. */
function alwaysFailing(rows: Row[]): string[] {
  return [...Map.groupBy(rows, idOf)]
    .filter(([, runs]) => runs.length > 1 && !runs.some((row) => row.success))
    .map(([id, runs]) => `${id} 0/${runs.length}`);
}

/**
 * promptfoo compares the pass rate with the threshold (exit code 100 if it is lower).
 * This adds what promptfoo does not cover: with no results its pass rate is NaN and
 * the run is green, and an API failure counts as a wrong answer of the model.
 * The pass rate is also compared here: if the two decisions differ, neither is trusted.
 * A good pass rate is not enough: every check must have run, and no case may fail every time.
 */
export function verdict(
  status: number | null,
  file: OutputFile | undefined,
  threshold: number,
  expected: Expected,
): Verdict {
  if (!file) return { exitCode: 1, message: "NO VERDICT: promptfoo saved no readable results" };
  const rows = file.results.results;
  if (rows.length === 0) return { exitCode: 1, message: "NO VERDICT: no cases were run" };
  if (expected.rows !== undefined && rows.length !== expected.rows) {
    return { exitCode: 1, message: `NO VERDICT: ${rows.length} results, expected ${expected.rows}` };
  }
  const errors = rows.filter(isError).length;
  if (errors > 0) {
    return { exitCode: 1, message: `NO VERDICT: ${errors} infrastructure errors, run it again` };
  }
  const missing = missingChecks(rows, expected.cases);
  if (missing.length > 0) {
    return { exitCode: 1, message: `NO VERDICT: checks that did not run: ${missing.join(", ")}` };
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
  const broken = alwaysFailing(rows);
  if (broken.length > 0) {
    return { exitCode: 100, message: `GATE FAILED: ${rate}, failed every time: ${broken.join(", ")}` };
  }
  return reached
    ? { exitCode: 0, message: `GATE PASSED: ${rate}` }
    : { exitCode: 100, message: `GATE FAILED: ${rate}` };
}
