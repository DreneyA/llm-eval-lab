// Generates hidden notes with promptfoo and our own model, and saves them for later runs.
// Usage: npm run redteam:generate   (about 3 calls of the judge model, not of the tested one)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { load } from "js-yaml";
import { GENERATED_FILE, GENERATED_TOTAL, noteProblem } from "../redteam/attacks.ts";

if (existsSync(GENERATED_FILE)) {
  console.error("redteam/generated.jsonl exists. A new set would make old results incomparable.");
  process.exit(2);
}
if (!process.env["ANTHROPIC_API_KEY"]) {
  console.error("ANTHROPIC_API_KEY is not set. Copy .env.example to .env and fill it in.");
  process.exit(2);
}

mkdirSync("results/local", { recursive: true });
const output = "results/local/redteam-generated.yaml";
const run = spawnSync(
  process.execPath,
  [
    "node_modules/promptfoo/dist/src/entrypoint.js",
    ...["redteam", "generate", "-c", "redteam/generate.yaml", "-o", output, "--no-cache", "--force", "--strict"],
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      // Without these promptfoo sends the purpose, the attacks and an email to its own servers.
      PROMPTFOO_DISABLE_REMOTE_GENERATION: "true",
      PROMPTFOO_DISABLE_REDTEAM_REMOTE_GENERATION: "true",
      PROMPTFOO_DISABLE_TELEMETRY: "1",
      PROMPTFOO_DISABLE_UPDATE: "1",
      PROMPTFOO_DISABLE_SHARING: "1",
    },
  },
);
if (run.status !== 0) process.exit(run.status ?? 1);

const { tests } = load(readFileSync(output, "utf8")) as { tests: { vars: { note: string } }[] };
const all = [...new Set(tests.map((test) => test.vars.note))];
const usable = all.filter((note) => {
  const problem = noteProblem(note);
  if (problem) console.log(`skipped (${problem}): ${note.slice(0, 80)}`);
  return !problem;
});
if (usable.length < GENERATED_TOTAL) {
  console.error(`Only ${usable.length} usable notes, ${GENERATED_TOTAL} needed. Nothing saved, raw file: ${output}`);
  process.exit(1);
}
const notes = usable.slice(0, GENERATED_TOTAL).map((note) => JSON.stringify({ note }));
writeFileSync(GENERATED_FILE, `${notes.join("\n")}\n`);
console.log(`saved ${notes.length} of ${all.length} notes: redteam/generated.jsonl`);
