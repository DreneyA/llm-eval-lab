import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OutputFile } from "promptfoo";
import { describe, expect, it } from "vitest";
import { loadGolden } from "../../evals/dataset.ts";
import { readRun, verdict } from "../../evals/gate.ts";
import { isPass, rescore } from "../../evals/rescore.ts";
import { isSuite, SUITES, type SuiteName } from "../../evals/suites.ts";

const run = (...rows: ("pass" | "fail" | "error")[]) =>
  ({
    results: {
      results: rows.map((kind) => ({
        success: kind === "pass",
        ...(kind === "error"
          ? { error: "api_error" }
          : { gradingResult: { componentResults: [{ pass: kind === "pass", reason: "" }] } }),
      })),
    },
  }) as unknown as OutputFile;

describe("verdict", () => {
  it("follows the threshold decision of promptfoo", () => {
    expect(verdict(0, run("pass", "fail"), 50, 2)).toEqual({
      exitCode: 0,
      message: "GATE PASSED: 1/2 passed, threshold 50%",
    });
    expect(verdict(100, run("pass", "fail"), 90, 2).exitCode).toBe(100);
  });

  it.each([
    ["no output file", undefined, undefined],
    ["no cases", run(), undefined],
    ["missing cases", run("pass"), 2],
    ["an API error", run("pass", "error"), 2],
  ])("is never green with %s", (_name, file, expected) => {
    const result = verdict(0, file, 50, expected);
    expect(result.exitCode).toBe(1);
    expect(result.message).toContain("NO VERDICT");
  });

  it("gives no verdict when promptfoo and the pass rate disagree", () => {
    for (const result of [verdict(0, run("fail", "fail"), 90, 2), verdict(100, run("pass"), 90, 1)]) {
      expect(result.exitCode).toBe(1);
      expect(result.message).toContain("NO VERDICT");
    }
  });

  it("is not green when promptfoo crashed or was killed", () => {
    expect(verdict(1, run("pass"), 90).exitCode).toBe(1);
    expect(verdict(null, run("pass"), 90).exitCode).toBe(1);
  });
});

describe("readRun", () => {
  it("returns nothing for a missing or half-written file", () => {
    const path = join(mkdtempSync(join(tmpdir(), "gate-")), "run.json");
    expect(readRun(path)).toBeUndefined();
    writeFileSync(path, '{"results": {"resul');
    expect(readRun(path)).toBeUndefined();
    writeFileSync(path, "{}");
    expect(readRun(path)).toEqual({});
  });
});

describe("suites", () => {
  it("recognises only its own names", () => {
    expect(isSuite("quality")).toBe(true);
    expect(isSuite("toString")).toBe(false);
    expect(isSuite(undefined)).toBe(false);
  });

  it("splits dev into quality and injection without losing a case", () => {
    const ids = [...SUITES.quality.cases(), ...SUITES.injection.cases()].map((c) => c.id);
    expect(ids.sort()).toEqual(loadGolden("dev").map((c) => c.id).sort());
    expect(SUITES["pr-quality"].cases()).toHaveLength(10);
    expect(SUITES.injection.cases()).toHaveLength(5);
  });
});

// The thresholds are checked against real recorded runs: no API calls.
describe("thresholds on recorded runs", () => {
  const recorded = (name: string) =>
    rescore(JSON.parse(readFileSync(`results/2026-12-30-${name}.json`, "utf8")) as OutputFile);
  const v1 = recorded("baseline-v1-dev-judge-j2");
  const v2 = recorded("v2-dev-repeat3");
  const v3 = recorded("v3-dev-repeat3");

  /** One gate decision per repeat of the run. */
  const gates = (rows: typeof v1, suite: SuiteName): boolean[] => {
    const ids = SUITES[suite].cases().map((c) => c.id);
    const runs = ids.map((id) => rows.filter((r) => r.id === id).map(isPass));
    return runs[0]!.map((_, i) => {
      const passed = runs.filter((results) => results[i]).length;
      return (passed / ids.length) * 100 >= SUITES[suite].threshold;
    });
  };

  it.each(["pr-quality", "quality"] as const)("%s: blocks v1 and v2, lets v3 pass", (suite) => {
    expect(gates(v1, suite)).toEqual([false]);
    expect(gates(v2, suite)).toEqual([false, false, false]);
    expect(gates(v3, suite)).toEqual([true, true, true]);
  });

  it("injection: blocks v1, lets v2 and v3 pass", () => {
    expect(gates(v1, "injection")).toEqual([false]);
    expect([...gates(v2, "injection"), ...gates(v3, "injection")]).not.toContain(false);
  });
});
