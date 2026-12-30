import { describe, expect, it, vi } from "vitest";
import type { ExtractionErrorCode } from "../../src/errors.ts";
import { extractResume, MAX_RESUME_CHARS } from "../../src/extractResume.ts";
import type { ModelClient, ModelReply } from "../../src/modelClient.ts";
import type { Resume } from "../../src/schema.ts";

const VALID: Resume = {
  name: "Mira Talvenko",
  headline: "Backend Developer",
  skills: ["Go", "PostgreSQL"],
  experience: [
    {
      company: "Northwind Ledger",
      title: "Backend Developer",
      startDate: "2021-03",
      endDate: "present",
    },
  ],
  languages: [{ name: "English", level: "C1" }],
  summary: "Backend developer working with Go.",
};

const EMPTY: Resume = {
  name: null,
  headline: null,
  skills: [],
  experience: [],
  languages: [],
  summary: null,
};

function fakeClient(text: string, overrides: Partial<ModelReply> = {}) {
  const complete = vi.fn<ModelClient["complete"]>().mockResolvedValue({
    text,
    stopReason: "end_turn",
    model: "fake-model",
    usage: { inputTokens: 10, outputTokens: 20 },
    ...overrides,
  });
  return { complete };
}

function withJob(job: Partial<Resume["experience"][number]>): string {
  return JSON.stringify({ ...VALID, experience: [{ ...VALID.experience[0], ...job }] });
}

async function expectError(run: Promise<unknown>, code: ExtractionErrorCode, details = {}) {
  await expect(run).rejects.toMatchObject({ name: "ExtractionError", code, details });
}

describe("extractResume: success", () => {
  it("returns null for a name guessed from an email address", async () => {
    const client = fakeClient(JSON.stringify({ ...VALID, name: "m.talvenko" }));
    const { data } = await extractResume("Backend Developer\nm.talvenko@example.com", client);
    expect(data).toEqual({ ...VALID, name: null });
  });

  it("returns validated data with model and usage", async () => {
    const resume = "Mira Talvenko\nBackend Developer";
    const result = await extractResume(resume, fakeClient(JSON.stringify(VALID)));

    expect(result).toEqual({
      data: VALID,
      model: "fake-model",
      usage: { inputTokens: 10, outputTokens: 20 },
    });
  });

  it("accepts null and empty arrays for missing facts", async () => {
    const result = await extractResume("some resume", fakeClient(JSON.stringify(EMPTY)));

    expect(result.data).toEqual(EMPTY);
  });

  it("sends resume text only in the user message", async () => {
    const client = fakeClient(JSON.stringify(VALID));

    await extractResume("UNIQUE-RESUME-MARKER", client);

    const request = client.complete.mock.calls[0]![0];
    expect(request.user).toContain("UNIQUE-RESUME-MARKER");
    expect(request.system).not.toContain("UNIQUE-RESUME-MARKER");
  });
});

describe("extractResume: input validation", () => {
  it.each([
    ["empty", ""],
    ["whitespace only", " \n\t "],
    ["over the limit", "x".repeat(MAX_RESUME_CHARS + 1)],
  ])("rejects %s input without calling the model", async (_label, input) => {
    const client = fakeClient(JSON.stringify(VALID));

    await expectError(extractResume(input, client), "invalid_input");
    expect(client.complete).not.toHaveBeenCalled();
  });

  it("accepts input exactly at the limit", async () => {
    const client = fakeClient(JSON.stringify(VALID));

    await extractResume("x".repeat(MAX_RESUME_CHARS), client);

    expect(client.complete).toHaveBeenCalledOnce();
  });
});

describe("extractResume: bad model output", () => {
  it.each([
    ["plain text", "Sorry, I cannot do that."],
    ["empty reply", ""],
    ["markdown fence", "```json\n{}\n```"],
  ])("reports invalid JSON: %s", async (_label, text) => {
    await expectError(extractResume("resume", fakeClient(text)), "invalid_json", {
      rawOutput: text,
      usage: { inputTokens: 10, outputTokens: 20 },
    });
  });

  it.each([
    ["missing key", JSON.stringify({ ...VALID, skills: undefined })],
    ["wrong type", JSON.stringify({ ...VALID, skills: "Go" })],
    ["unexpected key", JSON.stringify({ ...VALID, email: "a@example.com" })],
    ["free-form date", withJob({ startDate: "March 2021" })],
    ["impossible month", withJob({ startDate: "2021-13" })],
    ["present as start date", withJob({ startDate: "present" })],
    ["JSON null", "null"],
  ])("reports schema mismatch: %s", async (_label, text) => {
    await expectError(extractResume("resume", fakeClient(text)), "schema_mismatch");
  });

  it("names the failing field", async () => {
    const run = extractResume("resume", fakeClient(withJob({ startDate: "March 2021" })));

    await expectError(run, "schema_mismatch", {
      issues: [expect.stringContaining("experience.0.startDate")],
    });
  });

  it.each(["max_tokens", "refusal", "schema_enforcement_failed", null])(
    "rejects valid JSON when stop reason is %s",
    async (stopReason) => {
      const client = fakeClient(JSON.stringify(VALID), { stopReason });

      await expectError(extractResume("resume", client), "incomplete_output", { stopReason });
    },
  );

  it("does not retry bad output", async () => {
    const client = fakeClient("not json");

    await expectError(extractResume("resume", client), "invalid_json");
    expect(client.complete).toHaveBeenCalledOnce();
  });
});
