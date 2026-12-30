import type { OutputFile } from "promptfoo";
import { afterEach, describe, expect, it, vi } from "vitest";
import { codeChecks } from "../../evals/checks.ts";
import { assertions } from "../../evals/config.ts";
import { loadGolden } from "../../evals/dataset.ts";
import JudgeProvider, { JUDGE_ERROR, JUDGE_MODEL, judgePrompt, NO_SUMMARY } from "../../evals/judge.ts";
import { costUsd, hasPrice } from "../../evals/pricing.ts";
import ExtractorProvider from "../../evals/provider.ts";
import { isError, summarize } from "../../evals/report.ts";
import { DEFAULT_MODEL } from "../../src/modelClient.ts";

// Real providers and SDK; only the network is fake.
function mockApi(text: string, status = 200) {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  const fetchMock = vi.fn(async () =>
    Response.json(
      status === 200
        ? {
            content: [{ type: "text", text }],
            model: "any",
            stop_reason: "end_turn",
            usage: { input_tokens: 1000, output_tokens: 100 },
          }
        : { type: "error", error: { type: "x", message: "boom" } },
      { status },
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("JudgeProvider", () => {
  it("returns the verdict with its cost", async () => {
    mockApi('{"reason":"ok","pass":true}');
    expect(await new JudgeProvider().callApi(judgePrompt("R", "S"))).toMatchObject({
      output: { pass: true, score: 1, reason: "ok" },
      cost: 0.003,
    });
  });

  it("does not call the model for an empty summary", async () => {
    const fetchMock = mockApi("");
    const response = await new JudgeProvider().callApi(judgePrompt("R", ""));
    expect(response.output).toMatchObject({ pass: false, reason: NO_SUMMARY });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["API failure", "", 400],
    ["unusable reply", "not json", 200],
  ])("reports %s as an error, not a verdict", async (_label, text, status) => {
    mockApi(text, status);
    const response = await new JudgeProvider().callApi(judgePrompt("R", "S"));
    expect(response.error).toContain(JUDGE_ERROR);
    expect(response.output).toBeUndefined();
  });
});

describe("ExtractorProvider", () => {
  const call = () =>
    new ExtractorProvider().callApi("", {
      vars: { resume: "R" },
      prompt: { raw: "", label: "" },
    });

  it("turns bad model output into a billed output, not an error", async () => {
    mockApi("not json");
    const response = await call();
    expect(response.error).toBeUndefined();
    expect(response).toMatchObject({
      output: { extractionError: "invalid_json" },
      tokenUsage: { total: 1100 },
    });
    expect(response.cost).toBeCloseTo(0.00015);
  });

  it("turns an API failure into an error", async () => {
    mockApi("", 400);
    expect((await call()).error).toContain("api_error");
  });
});

describe("pricing", () => {
  it("knows both models and nothing else", () => {
    expect(hasPrice(DEFAULT_MODEL) && hasPrice(JUDGE_MODEL)).toBe(true);
    expect(costUsd("unknown", { inputTokens: 1, outputTokens: 1 })).toBeUndefined();
  });
});

describe("config", () => {
  // rescore.ts uses codeChecks, promptfoo uses the config: they must not drift apart.
  it.each(loadGolden("dev"))("$id: config and codeChecks run the same checks", (c) => {
    const metrics = assertions(c).map((a) => a.metric).filter((m) => m !== "summary-faithful");
    expect(metrics.sort()).toEqual(Object.keys(codeChecks({}, c)).sort());
  });
});

describe("report", () => {
  const check = (metric: string, pass: boolean, reason = "") => ({
    pass,
    score: 0,
    reason,
    assertion: { type: "javascript", metric },
  });
  const row = (checks: object[] | null, extra = {}) => ({
    success: false,
    cost: 0.001,
    testCase: { metadata: { category: "normal" } },
    ...(checks ? { gradingResult: { componentResults: checks } } : {}),
    ...extra,
  });
  const rows = [
    row([check("name", true)], { success: true }),
    row([check("name", false)]),
    row([check("summary-faithful", false, `${JUDGE_ERROR} boom`)]),
    row([check("summary-faithful", false, NO_SUMMARY)]),
    row(null, { error: "api_error" }),
  ];

  it("separates errors from failures", () => {
    expect(rows.map((r) => isError(r as never))).toEqual([false, false, true, false, true]);
  });

  it("prints results per category and the full cost", () => {
    const file = {
      results: {
        results: rows,
        stats: { tokenUsage: { assertions: { prompt: 1000, completion: 100 } } },
      },
    } as unknown as OutputFile;
    const text = summarize(file);
    expect(text).toContain("normal: 1/5 passed, 2 errors");
    expect(text).toContain("failed check summary-faithful (no summary): 1");
    expect(text).toContain("cost: $0.0080 (extractor $0.0050, judge $0.0030)");
  });
});
