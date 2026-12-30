import { ExtractionError } from "./errors.ts";
import { groundedName } from "./groundedName.ts";
import type { ModelClient, ModelReply } from "./modelClient.ts";
import { buildUserMessage, SYSTEM_PROMPT } from "./prompt.ts";
import { ResumeSchema, type Resume } from "./schema.ts";

/** Caps the cost of a single call. Longer input is rejected, never silently cut. */
export const MAX_RESUME_CHARS = 50_000;

export interface ExtractionResult {
  data: Resume;
  model: string;
  usage: ModelReply["usage"];
}

/**
 * Resume text in, validated data out. Throws ExtractionError on failure.
 * Bad output is not retried here: a hidden retry would hide instability from the evals.
 */
export async function extractResume(
  resumeText: string,
  client: ModelClient,
): Promise<ExtractionResult> {
  if (resumeText.trim() === "") {
    throw new ExtractionError("invalid_input", "Resume text is empty");
  }
  if (resumeText.length > MAX_RESUME_CHARS) {
    throw new ExtractionError("invalid_input", `Resume text exceeds ${MAX_RESUME_CHARS} characters`);
  }

  const reply = await client.complete({
    system: SYSTEM_PROMPT,
    user: buildUserMessage(resumeText),
  });

  const data = parseReply(reply);
  data.name = groundedName(data.name, resumeText);
  return { data, model: reply.model, usage: reply.usage };
}

function parseReply({ text, stopReason, usage }: ModelReply): Resume {
  // Check first: a truncated or refused reply must not reach the parser.
  if (stopReason !== "end_turn") {
    throw new ExtractionError("incomplete_output", `Model stopped early: ${stopReason}`, {
      stopReason,
      rawOutput: text,
      usage,
    });
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    throw new ExtractionError("invalid_json", "Model reply is not valid JSON", {
      rawOutput: text,
      usage,
      cause,
    });
  }

  const parsed = ResumeSchema.safeParse(json);
  if (!parsed.success) {
    throw new ExtractionError("schema_mismatch", "Model reply does not match the schema", {
      rawOutput: text,
      usage,
      issues: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    });
  }
  return parsed.data;
}
