import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import JudgeProvider, {
  JUDGE_MODEL,
  JUDGE_SYSTEM,
  JUDGE_VERSION,
  judgeHash,
  judgePrompt,
} from "../../evals/judge.ts";

const read = (name: string) => JSON.parse(readFileSync(`calibration/${name}.json`, "utf8"));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// If this fails, the judge changed. Do not edit the hash: raise JUDGE_VERSION and run
// npm run calibrate -- calibration/judge-<version>.json   (20 paid calls)
it("the current judge is the one that was calibrated", () => {
  const { judge, model, judgeHash: calibrated } = read(`judge-${JUDGE_VERSION}`);
  expect({ judge, model, calibrated }).toEqual({
    judge: JUDGE_VERSION,
    model: JUDGE_MODEL,
    calibrated: judgeHash(),
  });
});

// A new calibration with bad verdicts must not pass only because it exists.
it("the calibrated judge agrees with at least 18 of the 20 final labels", () => {
  const labels = { ...read("labels").labels, ...read("adjudicated").labels };
  const verdicts: { n: number; pass: boolean }[] = read(`judge-${JUDGE_VERSION}`).verdicts;
  expect(verdicts.map((v) => v.n).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  expect(verdicts.filter((v) => labels[v.n] === (v.pass ? "yes" : "no")).length).toBeGreaterThanOrEqual(18);
});

it("the judge sends the model and rules that are hashed, at the calibrated effort", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  const fetchMock = vi.fn(async (_url: unknown, _init: { body: string }) => Response.json({}, { status: 400 }));
  vi.stubGlobal("fetch", fetchMock);
  await new JudgeProvider().callApi(judgePrompt("R", "S"));
  const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
  expect(body).toMatchObject({
    model: JUDGE_MODEL,
    system: JUDGE_SYSTEM,
    messages: [{ role: "user", content: judgePrompt("R", "S") }],
    output_config: { effort: "medium" },
  });
});
