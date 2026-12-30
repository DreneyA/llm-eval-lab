import type { OutputFile } from "promptfoo";
import { codeChecks } from "./checks.ts";
import { loadGolden } from "./dataset.ts";
import { NO_SUMMARY } from "./judge.ts";
import { isError } from "./report.ts";

export interface Rescored {
  id: string;
  category: string;
  /** Result recorded when the run was made. */
  before: boolean;
  error: boolean;
  failed: string[];
}

export const isPass = (row: Rescored): boolean => !row.error && row.failed.length === 0;

/** Applies the current code checks to a saved run. Outputs and judge verdicts are reused. */
export function rescore(run: OutputFile): Rescored[] {
  const golden = new Map([...loadGolden("dev"), ...loadGolden("holdout")].map((c) => [c.id, c]));
  return run.results.results.map((row) => {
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
    return { ...base, error: false, failed: Object.keys(checks).filter((m) => !checks[m]!.pass) };
  });
}
