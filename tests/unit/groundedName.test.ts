import { describe, expect, it } from "vitest";
import { MAX_RESUME_CHARS } from "../../src/extractResume.ts";
import { groundedName } from "../../src/groundedName.ts";

const resume = [
  "Payroll Specialist",
  "a.rowntree@example.com | https://example.com/dana-voss | @dvoss",
  "linkedin.com/in/mira-talvenko, oskarlind.dev",
].join("\n");

describe("groundedName", () => {
  it.each([
    "a.rowntree", "A. Rowntree", "Rowntree", // email
    "Dana Voss", "dvoss", "Mira Talvenko", "Oskar Lind", // links and handles
    "Somebody Else",
    "Al", // a part of "Specialist"
    "A.", "A B", "123", "  ", "", // no word to check
  ])("removes a name that is only in an address or nowhere: %j", (name) =>
    expect(groundedName(name, resume)).toBeNull(),
  );

  it.each([
    ["Priya Holmqvist", "PRIYA HOLMQVIST\npriya@example.com"],
    ["Priya Holmqvist", "Priya Holmqvist|priya@example.com"],
    ["Priya Holmqvist", "Priya Holmqvist<priya@example.com>"],
    ["Priya Holmqvist", "Holmqvist, Priya"],
    ["Priya Holmqvist", "Priya\nHolmqvist"],
    ["Priya Holmqvist", "PriyaHolmqvist QA"],
    ["P. Holmqvist", "P.Holmqvist"],
    ["J. Smith", "John Smith"],
    ["Priya", "P R I Y A"],
    ["P R I Y A", "P R I Y A\nQA engineer"],
    ["Al Li", "Al Li, QA"],
    ["Ana-María O'Neil", "Ana-María O'Neil"],
    ["José Peña", "José Peña".normalize("NFD")],
    ["Олена Коваль", "Олена Коваль"],
    ["王芳", "姓名王芳"],
    ["王 芳", "王 芳 QA"],
  ])("keeps %s from %j", (name, text) => expect(groundedName(name, text)).toBe(name));

  // Single letters are common in ordinary text, so finding them there proves nothing.
  it.each([
    ["A.", "Built a service\na.rowntree@example.com"],
    ["A. B.", "A/B testing\na.b@example.com"],
    ["A. B. C.", "Vitamin C, plan B, a team\na.b.c@example.com"],
  ])("removes %s, which is not a name in %j", (name, text) => expect(groundedName(name, text)).toBeNull());

  it("keeps null", () => expect(groundedName(null, resume)).toBeNull());

  // The first version took 1.7 s here: quadratic time on one accepted input.
  it.each(["x", "a.", "a/", "@", "www.", "a.com", "x "])("is fast on the longest input of %j", (part) => {
    const text = part.repeat(MAX_RESUME_CHARS / part.length);
    const start = performance.now();
    groundedName("Mira Talvenko", text);
    expect(performance.now() - start).toBeLessThan(300);
  });
});
