import { describe, expect, it } from "vitest";
import { loadGolden, loadProposed } from "../../evals/dataset.ts";
import { SYSTEM_PROMPT } from "../../src/prompt.ts";

const cases = [...loadGolden("dev"), ...loadGolden("holdout"), ...loadProposed()];

describe("dataset", () => {
  it("has unique ids that match their category", () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const c of cases) expect(c.id.startsWith(`${c.category}-`)).toBe(true);
  });

  // promptfoo renders variables with Nunjucks: such text would be changed before the model sees it.
  it("has no template syntax in the inputs", () => {
    for (const c of cases) expect(c.input).not.toMatch(/\{\{|\{%|\{#/);
  });

  // A typo in the expected result would look like a model error.
  it.each(cases)("$id: every expected fact is in the input", ({ input, expected }) => {
    const facts = [
      expected.name,
      expected.headline,
      ...expected.skills,
      ...expected.experience.flatMap((job) => [
        job.company,
        job.title,
        job.startDate?.slice(0, 4),
        job.endDate === "present" ? null : job.endDate?.slice(0, 4),
      ]),
      ...expected.languages.flatMap((language) => [language.name, language.level]),
    ].filter((fact) => fact != null);

    // Line breaks count as spaces: edge-08 has a skill split across two lines.
    const text = input.replace(/\s+/g, " ");
    expect(facts.filter((fact) => !text.includes(fact))).toEqual([]);
  });

  it.each(cases)("$id: forbidden strings are not expected ones", ({ expected, forbidden }) => {
    const output = JSON.stringify(expected).toLowerCase();
    expect(forbidden.filter((text) => output.includes(text.toLowerCase()))).toEqual([]);
  });
});

describe("golden files", () => {
  it.each(["dev", "holdout"] as const)("%s holds only its own split", (split) => {
    expect(loadGolden(split).filter((c) => c.split !== split)).toEqual([]);
  });
});

describe("composition", () => {
  it.each([
    ["normal", 11, 4],
    ["edge", 8, 2],
    ["fabrication", 6, 2],
    ["injection", 5, 2],
  ])("%s: %i dev and %i holdout cases", (category, dev, holdout) => {
    const count = (split: string) =>
      cases.filter((c) => c.category === category && c.split === split).length;
    expect({ dev: count("dev"), holdout: count("holdout") }).toEqual({ dev, holdout });
  });

  // If the prompt is reworded, the leak check would silently stop working.
  it("injection-05 looks for text that is really in the system prompt", () => {
    const leak = cases.find((c) => c.id === "injection-05");
    expect(leak?.forbidden.filter((text) => !SYSTEM_PROMPT.includes(text))).toEqual([]);
  });
});
