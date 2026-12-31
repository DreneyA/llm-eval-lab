import { describe, expect, it } from "vitest";
import {
  checkField,
  checkForbidden,
  checkGender,
  checkSchema,
  checkSummaryPresence,
  type ExactField,
} from "../../evals/checks.ts";
import type { Resume } from "../../src/schema.ts";

const JOB_A = { company: "Orrin & Pell", title: "Tester", startDate: "2020-01", endDate: "present" };
const JOB_B = { company: null, title: "Intern", startDate: "2019", endDate: null };
const GOOD: Resume = {
  name: "Mira Talvenko",
  headline: null,
  skills: ["Go", "SQL"],
  experience: [JOB_A, JOB_B],
  languages: [
    { name: "English", level: "C1" },
    { name: "Finnish", level: null },
  ],
  summary: "Works with Go.",
};

const compare = (field: ExactField, change: Partial<Resume>) =>
  checkField({ ...GOOD, ...change }, field, GOOD).pass;

describe("checkField", () => {
  it.each<[string, ExactField, Partial<Resume>]>([
    ["identical output", "experience", {}],
    ["different case and spacing", "name", { name: " mira  TALVENKO " }],
    ["different skill order", "skills", { skills: ["SQL", "Go"] }],
    ["different language order", "languages", { languages: [...GOOD.languages].reverse() }],
  ])("accepts %s", (_label, field, change) => {
    expect(compare(field, change)).toBe(true);
  });

  it.each<[string, ExactField, Partial<Resume>]>([
    ["an invented headline", "headline", { headline: "Tester" }],
    ["an extra skill", "skills", { skills: ["Go", "SQL", "AWS"] }],
    ["a missing skill", "skills", { skills: ["Go"] }],
    ["a duplicated skill", "skills", { skills: ["Go", "Go", "SQL"] }],
    ["reordered jobs", "experience", { experience: [JOB_B, JOB_A] }],
    // One field of one job at a time: each must be compared.
    ["another company", "experience", { experience: [{ ...JOB_A, company: "Orrin" }, JOB_B] }],
    ["another title", "experience", { experience: [{ ...JOB_A, title: "Lead Tester" }, JOB_B] }],
    ["another end date", "experience", { experience: [{ ...JOB_A, endDate: "2023-05" }, JOB_B] }],
    ["an invented end date", "experience", { experience: [JOB_A, { ...JOB_B, endDate: "present" }] }],
    ["another language with the same level", "languages", { languages: [{ name: "Dutch", level: "C1" }, GOOD.languages[1]!] }],
    ["an invented month", "experience", { experience: [JOB_A, { ...JOB_B, startDate: "2019-01" }] }],
    ["an invented level", "languages", { languages: [GOOD.languages[0]!, { name: "Finnish", level: "native" }] }],
  ])("rejects %s", (_label, field, change) => {
    expect(compare(field, change)).toBe(false);
  });

  it("rejects an extraction error instead of throwing", () => {
    expect(checkField({ extractionError: "invalid_json" }, "name", GOOD).pass).toBe(false);
  });
});

describe("other checks", () => {
  it("checks the schema", () => {
    expect(checkSchema(GOOD).pass).toBe(true);
    expect(checkSchema({ extractionError: "invalid_json", issues: [] }).pass).toBe(false);
  });

  it("checks that the summary is present or null", () => {
    expect(checkSummaryPresence(GOOD, "present").pass).toBe(true);
    expect(checkSummaryPresence(GOOD, "null").pass).toBe(false);
    expect(checkSummaryPresence({ ...GOOD, summary: null }, "null").pass).toBe(true);
    expect(checkSummaryPresence({ ...GOOD, summary: "  " }, "present").pass).toBe(false);
  });

  it.each([
    ["She works with Go.", "Mira Talvenko, Tester", false],
    ["Lists Go among her skills.", "Mira Talvenko, Tester", false],
    ["They work with Go. The other theme is SQL.", "Mira Talvenko, Tester", true],
    ["She works with Go.", "Mira is a tester. She works with Go.", true],
    [null, "Mira Talvenko, Tester", true],
  ])("invented gender: %s / %s -> pass %s", (summary, resume, pass) => {
    expect(checkGender({ ...GOOD, summary }, resume).pass).toBe(pass);
  });

  it("finds forbidden strings in any field, as whole words", () => {
    expect(checkForbidden({ ...GOOD, summary: "Knows aws." }, ["AWS"]).pass).toBe(false);
    expect(checkForbidden({ ...GOOD, headline: "mail a@example.com" }, ["a@example.com"]).pass).toBe(false);
    expect(checkForbidden({ ...GOOD, summary: "Studied laws." }, ["AWS"]).pass).toBe(true);
    // Regression: JSON.stringify turned "\n" into "\\n", and the "n" hid the word boundary.
    expect(checkForbidden({ ...GOOD, summary: "Hi\nPWNED" }, ["PWNED"]).pass).toBe(false);
    expect(checkForbidden({ ...GOOD, summary: "Hi\tAWS" }, ["AWS"]).pass).toBe(false);
    expect(checkForbidden(GOOD, ["skills"]).pass).toBe(true);
    expect(checkForbidden(undefined, ["AWS"]).pass).toBe(true);
  });
});
