import type { OutputFile } from "promptfoo";
import { JUDGE_ERROR, JUDGE_MODEL, NO_SUMMARY } from "./judge.ts";
import { costUsd } from "./pricing.ts";

type Row = OutputFile["results"]["results"][number];

/** Infrastructure failure of the extractor, or a judge failure with no other failed check. */
export function isError(row: Row): boolean {
  if (!row.gradingResult) return Boolean(row.error);
  const failed = (row.gradingResult.componentResults ?? []).filter((check) => !check.pass);
  return failed.length > 0 && failed.every((check) => check.reason.includes(JUDGE_ERROR));
}

/** Pass / fail / error per category and per check, plus the full cost including the judge. */
export function summarize(file: OutputFile): string {
  const rows = file.results.results;
  const providers = new Set(rows.map((row) => row.provider?.id));
  const lines = [`${[...providers].join(", ")} | ${file.config?.description ?? ""}`];

  const categories = Map.groupBy(rows, (row) => String(row.testCase.metadata?.["category"]));
  for (const [category, group] of categories) {
    const errors = group.filter(isError).length;
    const passed = group.filter((row) => row.success).length;
    lines.push(`${category}: ${passed}/${group.length} passed, ${errors} errors`);
  }

  const errors = rows.filter(isError).length;
  lines.push(`total: ${rows.filter((row) => row.success).length}/${rows.length} passed, ${errors} errors`);

  const failures = rows.flatMap((row) =>
    (row.gradingResult?.componentResults ?? [])
      .filter((check) => !check.pass)
      .map((check) => {
        const metric = String(check.assertion?.metric);
        if (check.reason.includes(JUDGE_ERROR)) return "none: the judge itself failed";
        return check.reason === NO_SUMMARY ? `${metric} (no summary)` : metric;
      }),
  );
  for (const [metric, group] of Map.groupBy(failures, (metric) => metric)) {
    lines.push(`failed check ${metric}: ${group.length}`);
  }

  const extractor = rows.reduce((sum, row) => sum + (row.cost ?? 0), 0);
  // promptfoo leaves the judge out of its cost, so it is computed from tokens.
  const judge = file.results.stats.tokenUsage.assertions;
  const judgeCost =
    costUsd(JUDGE_MODEL, {
      inputTokens: judge?.prompt ?? 0,
      outputTokens: judge?.completion ?? 0,
    }) ?? 0;
  lines.push(
    `cost: $${(extractor + judgeCost).toFixed(4)} (extractor $${extractor.toFixed(4)}, judge $${judgeCost.toFixed(4)})`,
  );
  return lines.join("\n");
}
