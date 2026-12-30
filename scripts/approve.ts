// Moves a reviewed batch into the golden dataset. Run only after human approval.
// Usage: npm run dataset:approve -- batch-01.json
import { appendFileSync, mkdirSync, renameSync } from "node:fs";
import { goldenFile, loadBatch, loadGolden, PROPOSED_DIR } from "../evals/dataset.ts";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run dataset:approve -- <batch.json>");
  process.exit(2);
}

const batch = loadBatch(file);
const known = new Set([...loadGolden("dev"), ...loadGolden("holdout")].map((c) => c.id));
const duplicates = batch
  .filter((c, i) => known.has(c.id) || batch.findIndex((other) => other.id === c.id) !== i)
  .map((c) => c.id);
if (duplicates.length > 0) {
  console.error(`Duplicate ids: ${duplicates.join(", ")}`);
  process.exit(1);
}

for (const c of batch) appendFileSync(goldenFile(c.split), `${JSON.stringify(c)}\n`);
// Keep the reviewed draft as a record of what was approved.
const reviewedDir = new URL("../reviewed/", PROPOSED_DIR);
mkdirSync(reviewedDir, { recursive: true });
renameSync(new URL(file, PROPOSED_DIR), new URL(file, reviewedDir));
console.log(`Approved ${batch.length} cases from ${file}`);
