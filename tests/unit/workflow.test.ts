import { readFileSync } from "node:fs";
import { load } from "js-yaml";
import { expect, it } from "vitest";

interface Job {
  if?: string;
  needs?: string[];
  env?: Record<string, string>;
  steps: { run?: string }[];
}
const { jobs } = load(readFileSync(".github/workflows/ci.yml", "utf8")) as { jobs: Record<string, Job> };

it("never pays for a push to main or a pull request from a fork", () => {
  expect(jobs["evals"]!.if).toBe(
    "github.event_name == 'workflow_dispatch' || " +
      "(github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository)",
  );
});

it("runs both gates on a pull request, 3 times per case, after all free checks", () => {
  const { needs, env, steps } = jobs["evals"]!;
  // With one run the gate cannot see a case that always fails.
  expect(env).toEqual({
    SUITE: "${{ github.event_name == 'pull_request' && 'pr-quality' || 'quality' }}",
    REPEAT: "${{ inputs.repeat || '3' }}",
  });
  expect(needs).toEqual(["check", "python"]);
  expect(steps.map((step) => step.run).filter((run) => run?.includes("eval"))).toEqual([
    'npm run eval -- "$SUITE" --repeat "$REPEAT"',
    'npm run eval -- injection --repeat "$REPEAT"',
  ]);
});
