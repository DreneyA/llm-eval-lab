import type { Assertion, TestCase, UnifiedConfig } from "promptfoo";
import { FIELDS } from "./checks.ts";
import type { EvalCase } from "./dataset.ts";
import { JUDGE_TEMPLATE, JUDGE_VERSION } from "./judge.ts";
import { SUITES, type SuiteName } from "./suites.ts";

const CHECKS = "file://../checks.ts";

export function assertions(c: EvalCase): Assertion[] {
  const checks: Assertion[] = [
    { type: "javascript", value: `${CHECKS}:schema`, metric: "schema" },
    ...FIELDS.map(
      (field): Assertion => ({
        type: "javascript",
        value: `${CHECKS}:field`,
        metric: field,
        config: { field, expected: c.expected },
      }),
    ),
    {
      type: "javascript",
      value: `${CHECKS}:summaryPresence`,
      metric: "summary-presence",
      config: { expected: c.summary },
    },
    { type: "javascript", value: `${CHECKS}:gender`, metric: "invented-gender" },
  ];
  if (c.forbidden.length > 0) {
    checks.push({
      type: "javascript",
      value: `${CHECKS}:forbidden`,
      metric: "forbidden",
      config: { strings: c.forbidden },
    });
  }
  // The judge is used only where code cannot decide: is the free text true?
  if (c.summary === "present") {
    checks.push({
      type: "llm-rubric",
      metric: "summary-faithful",
      transform: "output.summary ?? ''",
      value: "{{resume}}",
    });
  }
  return checks;
}

export function buildConfig(suite: SuiteName): Partial<UnifiedConfig> {
  return {
    description: `Resume extraction: ${suite}, judge ${JUDGE_VERSION}`,
    prompts: ["{{resume}}"],
    providers: ["file://../provider.ts"],
    defaultTest: {
      options: {
        provider: "file://../judge.ts",
        rubricPrompt: JUDGE_TEMPLATE,
      },
    },
    tests: SUITES[suite].cases().map(
      (c): TestCase => ({
        description: c.id,
        vars: { resume: c.input },
        metadata: { id: c.id, category: c.category, split: c.split },
        assert: assertions(c),
      }),
    ),
  };
}
