import { describe, expect, it, vi } from "vitest";
import { AnthropicModelClient, DEFAULT_MODEL } from "../../src/modelClient.ts";

// The real SDK runs here; only the network is fake.
function clientWith(fetchImpl: typeof fetch) {
  return new AnthropicModelClient({
    sdk: { apiKey: "test-key", maxRetries: 0, fetch: fetchImpl },
  });
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const REQUEST = { system: "SYSTEM", user: "USER" };

const MESSAGE = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: DEFAULT_MODEL,
  content: [
    { type: "thinking", thinking: "", signature: "sig" },
    { type: "text", text: '{"ok":true}' },
  ],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 11, output_tokens: 22 },
};

describe("AnthropicModelClient", () => {
  it("returns only text blocks, with stop reason, model and usage", async () => {
    const client = clientWith(async () => jsonResponse(200, MESSAGE));

    expect(await client.complete(REQUEST)).toEqual({
      text: '{"ok":true}',
      stopReason: "end_turn",
      model: DEFAULT_MODEL,
      usage: { inputTokens: 11, outputTokens: 22 },
    });
  });

  it("sends the prompt, model and JSON schema", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(200, MESSAGE));

    await clientWith(fetchMock).complete(REQUEST);

    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
    expect(body).toMatchObject({
      model: DEFAULT_MODEL,
      system: "SYSTEM",
      messages: [{ role: "user", content: "USER" }],
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    expect(body.output_config.format.schema.required).toEqual([
      "name",
      "headline",
      "skills",
      "experience",
      "languages",
      "summary",
    ]);
  });

  it.each([400, 401, 429, 500, 529])("maps HTTP %i to api_error", async (status) => {
    const client = clientWith(async () =>
      jsonResponse(status, { type: "error", error: { type: "some_error", message: "boom" } }),
    );

    await expect(client.complete(REQUEST)).rejects.toMatchObject({
      name: "ExtractionError",
      code: "api_error",
      details: { status },
    });
  });

  it("maps a network failure to api_error without a status", async () => {
    const client = clientWith(async () => {
      throw new TypeError("fetch failed");
    });

    await expect(client.complete(REQUEST)).rejects.toMatchObject({
      code: "api_error",
      details: { status: undefined },
    });
  });
});
