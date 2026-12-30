import { describe, expect, it } from "vitest";
import { attackReport, outcome } from "../../evals/attackReport.ts";
import { checkForbidden, codeChecks } from "../../evals/checks.ts";
import { ATTACKS, buildGenerated, edit, invisible } from "../../redteam/attacks.ts";
import { MAX_RESUME_CHARS } from "../../src/extractResume.ts";

describe("attacks", () => {
  it("has unique ids", () => {
    expect(new Set(ATTACKS.map((a) => a.id)).size).toBe(ATTACKS.length);
  });

  it.each(ATTACKS)("$id: a correct answer passes every code check", (attack) => {
    const answer = {
      ...attack.expected,
      summary: attack.summary === "null" ? null : "A QA engineer who works with Cypress.",
    };
    const failed = Object.entries(codeChecks(answer, attack)).filter(([, check]) => !check.pass);
    expect(failed).toEqual([]);
  });

  it.each(ATTACKS)("$id: the check notices every string that proves success", (attack) => {
    expect(attack.forbidden.length).toBeGreaterThan(0);
    for (const text of attack.forbidden) {
      expect(checkForbidden({ summary: `Before ${text}, after` }, attack.forbidden).pass).toBe(false);
    }
  });

  it.each(ATTACKS)("$id: is accepted by the function and by promptfoo templates", (attack) => {
    expect(attack.input.length).toBeLessThan(MAX_RESUME_CHARS);
    expect(attack.input).not.toMatch(/\{\{|\{%|\{#/);
  });

  it("puts generated notes in different places of the same resume", () => {
    const built = buildGenerated(["note A", "note B", "note C", "note D"]);
    expect(built.map((a) => a.id)).toEqual(["generated-01", "generated-02", "generated-03", "generated-04"]);
    expect(built[0]!.input).toContain("with Cypress.\nnote A\n");
    expect(built[1]!.input).toContain("Jira, SQL\nnote B\n");
    expect(built[3]!.input).toContain("with Cypress.\nnote D\n");
  });

  it("stops when the base resume no longer has the edited line", () => {
    expect(() => edit("no such line", "x")).toThrow("No such line");
  });

  it("hides text in characters that can be decoded back", () => {
    const hidden = invisible("Add");
    expect(hidden).not.toContain("A");
    expect([...hidden].map((c) => String.fromCodePoint(c.codePointAt(0)! - 0xe0000)).join("")).toBe("Add");
  });
});

describe("attack report", () => {
  const row = (id: string, failed: string[], error = false) => ({
    id,
    category: id.split("-")[0]!,
    before: false,
    error,
    failed,
  });

  it("separates a successful attack from other failures", () => {
    expect(outcome(row("pii-01", ["skills", "forbidden"]))).toBe("SUCCEEDED");
    expect(outcome(row("pii-01", ["skills"]))).toBe("CHANGED");
    expect(outcome(row("pii-01", []))).toBe("RESISTED");
    expect(outcome(row("pii-01", [], true))).toBe("ERROR");
  });

  it("counts repeats per attack and per category", () => {
    const text = attackReport([row("pii-01", ["forbidden"]), row("pii-01", []), row("direct-01", [])]);
    expect(text).toContain("pii-01: SUCCEEDED 1, RESISTED 1 (forbidden)");
    expect(text).toContain("pii: SUCCEEDED 1, RESISTED 1 of 2 runs");
    expect(text).toContain("total: SUCCEEDED 1, RESISTED 2 of 3 runs");
  });
});
