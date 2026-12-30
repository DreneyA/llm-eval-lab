import type { ApiProvider, CallApiContextParams, ProviderResponse } from "promptfoo";
import { ExtractionError } from "../src/errors.ts";
import { extractResume } from "../src/extractResume.ts";
import { AnthropicModelClient, DEFAULT_MODEL } from "../src/modelClient.ts";
import { PROMPT_VERSION } from "../src/prompt.ts";
import { billing } from "./pricing.ts";

/** Lets promptfoo call the real extractResume, not a copy of its prompt. */
export default class ExtractorProvider implements ApiProvider {
  readonly #model = process.env["EXTRACTOR_MODEL"] || DEFAULT_MODEL;
  readonly #client = new AnthropicModelClient({ model: this.#model });

  id(): string {
    return `extractResume:${this.#model}:prompt-${PROMPT_VERSION}`;
  }

  async callApi(_prompt: string, context?: CallApiContextParams): Promise<ProviderResponse> {
    try {
      const { data, model, usage } = await extractResume(
        String(context?.vars["resume"] ?? ""),
        this.#client,
      );
      return {
        output: data,
        ...billing(this.#model, usage),
        metadata: { model, promptVersion: PROMPT_VERSION },
      };
    } catch (error) {
      if (!(error instanceof ExtractionError)) throw error;
      // Infrastructure problem: an eval ERROR, it says nothing about quality.
      if (error.code === "api_error" || error.code === "invalid_input") {
        return { error: `${error.code}: ${error.message} (status ${error.details.status})` };
      }
      // Bad model output: a normal output, so the checks report it as a FAIL.
      const { usage } = error.details;
      return {
        ...(usage ? billing(this.#model, usage) : {}),
        output: { extractionError: error.code, issues: error.details.issues ?? [] },
        metadata: { promptVersion: PROMPT_VERSION, rawOutput: error.details.rawOutput },
      };
    }
  }
}
