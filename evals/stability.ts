import { isPass, type Rescored } from "./rescore.ts";

const countBy = (values: string[]): string =>
  [...Map.groupBy(values, (v) => v)]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([value, group]) => `${value} ${group.length}`)
    .join(", ");

/** Per-case result of a run made with --repeat. Errors are left out of the pass rates. */
export function stability(rows: Rescored[]): string {
  const valid = rows.filter((r) => !r.error);
  const incomplete = [...new Set(rows.filter((r) => r.error).map((r) => r.id))];
  const cases = [...Map.groupBy(valid, (r) => r.id)].map(([id, runs]) => ({
    id,
    category: runs[0]!.category,
    runs,
    passed: runs.filter(isPass).length,
  }));
  const line = (label: string, category?: string) => {
    const inCategory = (r: { category: string }) => !category || r.category === category;
    const group = cases.filter(inCategory);
    const runs = group.reduce((sum, c) => sum + c.runs.length, 0);
    const passed = group.reduce((sum, c) => sum + c.passed, 0);
    // A case with an errored run was not checked every time.
    const always = group.filter((c) => c.passed === c.runs.length && !incomplete.includes(c.id)).length;
    const total = new Set(rows.filter(inCategory).map((r) => r.id)).size;
    const errors = rows.filter((r) => r.error && inCategory(r)).length;
    return `${label}: ${passed}/${runs} runs passed, ${always}/${total} cases passed every time, ${errors} errors`;
  };
  const list = (label: string, group: typeof cases) =>
    `${label} ${group.length}:${group
      .map((c) => `\n  ${c.id}: ${c.passed}/${c.runs.length} (${countBy(c.runs.flatMap((r) => r.failed))})`)
      .join("")}`;

  return [
    ...[...new Set(rows.map((r) => r.category))].map((category) => line(category, category)),
    line("total"),
    "",
    list("flaky", cases.filter((c) => c.passed > 0 && c.passed < c.runs.length)),
    list("always failing", cases.filter((c) => c.passed === 0)),
    ...(incomplete.length > 0 ? [`incomplete ${incomplete.length}: ${incomplete.join(", ")}`] : []),
  ].join("\n");
}
