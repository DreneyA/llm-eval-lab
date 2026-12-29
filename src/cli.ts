import { readFile } from "node:fs/promises";
import { ExtractionError } from "./errors.ts";
import { extractResume } from "./extractResume.ts";
import { AnthropicModelClient, DEFAULT_MODEL } from "./modelClient.ts";

const path = process.argv[2];
if (!path) {
  console.error("Usage: npm run extract -- <resume.txt>");
  process.exit(2);
}
if (!process.env["ANTHROPIC_API_KEY"]) {
  console.error("ANTHROPIC_API_KEY is not set. Copy .env.example to .env and fill it in.");
  process.exit(2);
}

try {
  const client = new AnthropicModelClient({
    model: process.env["EXTRACTOR_MODEL"] || DEFAULT_MODEL,
  });
  const result = await extractResume(await readFile(path, "utf8"), client);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  if (!(error instanceof ExtractionError)) throw error;
  console.error(`${error.code}: ${error.message}`, error.details.issues ?? "");
  process.exitCode = 1;
}
