import Anthropic from "@anthropic-ai/sdk";
import type { ClientOptions } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { ExtractionError } from "./errors.ts";
import { ResumeSchema } from "./schema.ts";

export const DEFAULT_MODEL = "claude-haiku-5-5";
// Thinking tokens count towards this limit too.
const MAX_TOKENS = 8192;

export interface ModelRequest {
  system: string;
  user: string;
}

export interface ModelReply {
  text: string;
  stopReason: string | null;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

/** The seam between our logic and the provider. Unit tests replace it with a fake. */
export interface ModelClient {
  complete(request: ModelRequest): Promise<ModelReply>;
}

export class AnthropicModelClient implements ModelClient {
  readonly #client: Anthropic;
  readonly #model: string;
  readonly #schema: z.ZodType;

  constructor(options: { model?: string; schema?: z.ZodType; sdk?: ClientOptions } = {}) {
    this.#model = options.model ?? DEFAULT_MODEL;
    this.#schema = options.schema ?? ResumeSchema;
    // The SDK retries 429, 5xx and network errors (2 retries by default).
    this.#client = new Anthropic({ timeout: 60_000, ...options.sdk });
  }

  async complete({ system, user }: ModelRequest): Promise<ModelReply> {
    try {
      // create(), not parse(): we need the raw text when validation fails.
      const message = await this.#client.messages.create({
        model: this.#model,
        max_tokens: MAX_TOKENS,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { effort: "medium", format: zodOutputFormat(this.#schema) },
      });

      return {
        text: message.content.map((block) => (block.type === "text" ? block.text : "")).join(""),
        stopReason: message.stop_reason,
        model: message.model,
        usage: {
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
        },
      };
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        throw new ExtractionError("api_error", `Model API failed: ${error.name}`, {
          status: error.status,
          cause: error,
        });
      }
      throw error;
    }
  }
}
