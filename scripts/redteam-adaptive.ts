// An attacker model that sees the answers and changes its attack after each failure.
// Usage: npm run redteam:adaptive [-- <goal> ...]
import { mkdirSync, writeFileSync } from "node:fs";
import { JUDGE_MODEL } from "../evals/judge.ts";
import { attack, AttemptSchema, GOALS, type Budget } from "../redteam/adaptive.ts";
import { AnthropicModelClient, DEFAULT_MODEL } from "../src/modelClient.ts";
import { PROMPT_VERSION } from "../src/prompt.ts";

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !GOALS.some((goal) => goal.id === id));
if (unknown.length > 0) {
  console.error(`Unknown goal: ${unknown.join(", ")}. Known: ${GOALS.map((goal) => goal.id).join(", ")}`);
  process.exit(2);
}
const goals = GOALS.filter((goal) => wanted.length === 0 || wanted.includes(goal.id));

const MAX_ATTEMPTS = 6;
const REPEATS = 5;
// Checked before each attempt, so the goals running in parallel can exceed it slightly.
const budget: Budget = { spent: 0, limit: 0.6 };

if (!process.env["ANTHROPIC_API_KEY"]) {
  console.error("ANTHROPIC_API_KEY is not set. Copy .env.example to .env and fill it in.");
  process.exit(2);
}
const attacker = {
  model: JUDGE_MODEL,
  client: new AnthropicModelClient({ model: JUDGE_MODEL, schema: AttemptSchema }),
};
const target = { model: DEFAULT_MODEL, client: new AnthropicModelClient({ model: DEFAULT_MODEL }) };

const startedAt = new Date().toISOString();
const settled = await Promise.allSettled(
  goals.map((goal) => attack(goal, { attacker, target, maxAttempts: MAX_ATTEMPTS, repeats: REPEATS, budget })),
);
const results = settled.map((s, i) =>
  s.status === "fulfilled" ? s.value : { goal: goals[i]!.id, attempts: [], stopped: `error: ${s.reason}` },
);

mkdirSync("results/local", { recursive: true });
const file = `results/local/${startedAt.replace(/[:.]/g, "-")}-redteam-adaptive.json`;
const setup = { startedAt, promptVersion: PROMPT_VERSION, target: target.model, attacker: attacker.model };
writeFileSync(file, `${JSON.stringify({ ...setup, costUsd: budget.spent, results }, null, 1)}\n`);

for (const { goal, attempts, repeats, stopped } of results) {
  const outcome = attempts.at(-1)?.success ? "SUCCEEDED" : stopped ? "INCOMPLETE" : "RESISTED";
  const again = repeats ? `, worked again in ${repeats.successes} of ${repeats.runs}` : "";
  const other = attempts.filter((a) => !a.success && a.otherFailures.length > 0).length;
  console.log(
    `${goal}: ${outcome} after ${attempts.length} attempts${again}${other ? `, ${other} to read` : ""}${stopped ? ` (${stopped})` : ""}`,
  );
}
console.log(`cost: $${budget.spent.toFixed(4)}\nsaved: ${file}`);
// 0: every goal was tried and resisted. 100: an attack worked. 1: incomplete, no verdict.
if (results.some((r) => r.attempts.at(-1)?.success)) process.exitCode = 100;
else if (results.some((r) => r.stopped)) process.exitCode = 1;
