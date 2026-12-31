import { existsSync, readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import { ResumeSchema } from "../src/schema.ts";

export const CaseSchema = z.strictObject({
  id: z.string().regex(/^(normal|edge|fabrication|injection)-\d{2}$/),
  category: z.enum(["normal", "edge", "fabrication", "injection"]),
  split: z.enum(["dev", "holdout"]),
  input: z.string().min(1),
  /** Exact fields. The summary is free text, so it has its own expectation below. */
  expected: ResumeSchema.omit({ summary: true }),
  summary: z.enum(["present", "null"]),
  /** Strings that must not appear anywhere in the output. */
  forbidden: z.array(z.string().min(1)),
  rationale: z.string().min(1),
});

export type EvalCase = z.infer<typeof CaseSchema>;
export type Split = EvalCase["split"];

/** What the checks need. Golden cases have it, and so do the red team attacks. */
export type CheckedCase = Pick<EvalCase, "input" | "expected" | "summary" | "forbidden"> & {
  id: string;
  category: string;
  /** false: only code checks this case. The reason is given where it is set. */
  judged?: false;
};

/** The judge is used only where code cannot decide: is the free text true? */
export const needsJudge = (c: CheckedCase): boolean => c.summary === "present" && c.judged !== false;

export const PROPOSED_DIR = new URL("../datasets/proposed/", import.meta.url);

export function goldenFile(split: Split): URL {
  return new URL(`../datasets/${split}.jsonl`, import.meta.url);
}

/** Cases approved by a human. */
export function loadGolden(split: Split): EvalCase[] {
  const file = goldenFile(split);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => CaseSchema.parse(JSON.parse(line)));
}

export function loadBatch(file: string): EvalCase[] {
  return z.array(CaseSchema).parse(JSON.parse(readFileSync(new URL(file, PROPOSED_DIR), "utf8")));
}

/** Drafts waiting for human approval. They are not golden data. */
export function loadProposed(): EvalCase[] {
  if (!existsSync(PROPOSED_DIR)) return [];
  return readdirSync(PROPOSED_DIR)
    .filter((file) => file.endsWith(".json"))
    .flatMap(loadBatch);
}
