export type ExtractionErrorCode =
  | "invalid_input" // rejected before calling the model
  | "api_error" // HTTP or network failure
  | "incomplete_output" // refusal, token limit or any other abnormal stop
  | "invalid_json" // the reply is not JSON
  | "schema_mismatch"; // JSON of the wrong shape

export interface ExtractionErrorDetails {
  status?: number | undefined;
  stopReason?: string | null | undefined;
  /** Raw model reply, kept for debugging. May contain resume text: do not log it in production. */
  rawOutput?: string | undefined;
  issues?: string[] | undefined;
  /** Bad replies are billed too. */
  usage?: { inputTokens: number; outputTokens: number } | undefined;
  cause?: unknown;
}

export class ExtractionError extends Error {
  readonly code: ExtractionErrorCode;
  readonly details: ExtractionErrorDetails;

  constructor(code: ExtractionErrorCode, message: string, details: ExtractionErrorDetails = {}) {
    super(message, { cause: details.cause });
    this.name = "ExtractionError";
    this.code = code;
    this.details = details;
  }
}
