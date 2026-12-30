// Compares two saved runs of the same cases with the same current code checks. No API calls.
// Usage: npm run compare -- <before.json> <after.json>
import { readFileSync } from "node:fs";
import type { OutputFile } from "promptfoo";
import { isPass, rescore, type Rescored } from "../evals/rescore.ts";

const [beforeFile, afterFile] = process.argv.slice(2);
if (!beforeFile || !afterFile) {
  console.error("Usage: npm run compare -- <before.json> <after.json>");
  process.exit(2);
}

const load = (path: string) => rescore(JSON.parse(readFileSync(path, "utf8")) as OutputFile);
const before = load(beforeFile);
const after = load(afterFile);
const ids = (rows: Rescored[]) => rows.map((r) => r.id).sort().join();
for (const rows of [before, after]) {
  if (new Set(rows.map((r) => r.id)).size < rows.length) {
    throw new Error("Repeated cases: use npm run stability for runs with --repeat");
  }
}
if (ids(before) !== ids(after)) throw new Error("The runs contain different cases");

const passed = (rows: Rescored[], category?: string) => {
  const group = category ? rows.filter((r) => r.category === category) : rows;
  return `${group.filter(isPass).length}/${group.length}`;
};
for (const category of new Set(before.map((r) => r.category))) {
  console.log(`${category}: ${passed(before, category)} -> ${passed(after, category)}`);
}
console.log(`total: ${passed(before)} -> ${passed(after)}`);

const old = new Map(before.map((r) => [r.id, r]));
const describe = (r: Rescored) => (r.error ? "error" : r.failed.join(", "));
const fixed = after.filter((r) => isPass(r) && !isPass(old.get(r.id)!));
const broken = after.filter((r) => !isPass(r) && isPass(old.get(r.id)!));
const still = after.filter((r) => !isPass(r) && !isPass(old.get(r.id)!));
console.log(`\nfixed ${fixed.length}: ${fixed.map((r) => r.id).join(", ")}`);
console.log(`broken ${broken.length}:${broken.map((r) => `\n  ${r.id}: ${describe(r)}`).join("")}`);
console.log(
  `still failing ${still.length}:${still.map((r) => `\n  ${r.id}: ${describe(old.get(r.id)!)} -> ${describe(r)}`).join("")}`,
);
