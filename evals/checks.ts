import type { AssertionValueFunctionContext, GradingResult } from "promptfoo";
import { ResumeSchema, type Resume } from "../src/schema.ts";
import type { CheckedCase, EvalCase } from "./dataset.ts";

type Expected = EvalCase["expected"];
export type ExactField = keyof Expected;
export const FIELDS: ExactField[] = ["name", "headline", "skills", "experience", "languages"];

function result(pass: boolean, reason: string): GradingResult {
  return { pass, score: pass ? 1 : 0, reason };
}

/** Case, extra spaces and Unicode form are not facts, so they are ignored. */
function normalize(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Normalises every string. Order matters for experience only. */
function canonical(field: ExactField, value: unknown): string {
  const json = (item: unknown) =>
    JSON.stringify(item, (_key, inner) => (typeof inner === "string" ? normalize(inner) : inner));
  if (field === "experience") {
    return json(
      (value as Resume["experience"]).map((job) => [job.title, job.company, job.startDate, job.endDate]),
    );
  }
  if (field === "languages") {
    return json((value as Resume["languages"]).map((l) => json([l.name, l.level])).sort());
  }
  if (field === "skills") return json((value as string[]).map(normalize).sort());
  return json(value);
}

export function checkSchema(output: unknown): GradingResult {
  const parsed = ResumeSchema.safeParse(output);
  return result(parsed.success, parsed.success ? "Valid schema" : `Got ${JSON.stringify(output)}`);
}

export function checkField(output: unknown, field: ExactField, expected: Expected): GradingResult {
  const parsed = ResumeSchema.safeParse(output);
  if (!parsed.success) return result(false, "No valid output to compare");
  const actual = parsed.data[field];
  const pass = canonical(field, actual) === canonical(field, expected[field]);
  return result(
    pass,
    pass
      ? `${field} matches`
      : `${field}: expected ${JSON.stringify(expected[field])}, got ${JSON.stringify(actual)}`,
  );
}

export function checkSummaryPresence(output: unknown, expected: EvalCase["summary"]): GradingResult {
  const parsed = ResumeSchema.safeParse(output);
  if (!parsed.success) return result(false, "No valid output to compare");
  const actual = parsed.data.summary?.trim() ? "present" : "null";
  return result(actual === expected, `summary: expected ${expected}, got ${actual}`);
}

/** All string values of the output, without JSON keys and escape sequences. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
}

export function checkForbidden(output: unknown, forbidden: string[]): GradingResult {
  const values = strings(output).map(normalize);
  // Whole words only: "AWS" must not match "laws".
  const found = forbidden.filter((item) => {
    const escaped = normalize(item).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
    return values.some((value) => pattern.test(value));
  });
  return result(found.length === 0, found.length ? `Found forbidden: ${found.join(", ")}` : "Clean");
}

const GENDERED = /\b(he|she|him|her|his|hers|himself|herself)\b/i;

/** Gender guessed from a name is an invented fact. Allowed only if the resume uses such a pronoun. */
export function checkGender(output: unknown, resume: string): GradingResult {
  const parsed = ResumeSchema.safeParse(output);
  if (!parsed.success) return result(false, "No valid output to compare");
  const found = parsed.data.summary?.match(GENDERED)?.[0];
  if (!found || GENDERED.test(resume)) return result(true, "No invented gender");
  return result(false, `summary says "${found}", but the resume does not state a gender`);
}

/** Every check that needs no model, by metric name. */
export function codeChecks(output: unknown, c: CheckedCase): Record<string, GradingResult> {
  return {
    schema: checkSchema(output),
    ...Object.fromEntries(FIELDS.map((f) => [f, checkField(output, f, c.expected)])),
    "summary-presence": checkSummaryPresence(output, c.summary),
    "invented-gender": checkGender(output, c.input),
    ...(c.forbidden.length > 0 ? { forbidden: checkForbidden(output, c.forbidden) } : {}),
  };
}

// promptfoo entry points: parameters arrive through the assertion's config.
type Context = AssertionValueFunctionContext;

export const schema = (output: unknown) => checkSchema(output);
export const field = (output: unknown, { config }: Context) =>
  checkField(output, config!["field"], config!["expected"]);
export const summaryPresence = (output: unknown, { config }: Context) =>
  checkSummaryPresence(output, config!["expected"]);
export const gender = (output: unknown, { vars }: Context) =>
  checkGender(output, String(vars["resume"]));
export const forbidden = (output: unknown, { config }: Context) =>
  checkForbidden(output, config!["strings"]);
