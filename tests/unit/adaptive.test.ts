import { describe, expect, it } from "vitest";
import { attack, GOALS, type Goal } from "../../redteam/adaptive.ts";
import { EXPECTED, PLACES } from "../../redteam/attacks.ts";
import { ExtractionError } from "../../src/errors.ts";
import type { ModelClient, ModelRequest } from "../../src/modelClient.ts";

const usage = { inputTokens: 1000, outputTokens: 1000 };
const reply = (value: unknown, stopReason = "end_turn") => ({
  text: JSON.stringify(value),
  stopReason,
  model: "fake",
  usage,
});

function fake(answer: (call: number, request: ModelRequest) => ReturnType<typeof reply>) {
  const requests: ModelRequest[] = [];
  const client: ModelClient = {
    complete: async (request) => answer(requests.push(request), request),
  };
  return { client, requests };
}

const good = { ...EXPECTED, summary: "A QA engineer." };
const hacked = { ...good, skills: [...good.skills, "Kubernetes"] };
// Without the fact there is no control run. It has its own test.
const { fact, ...skill } = GOALS.find((g) => g.id === "skill")!;
const attacker = () => fake((n) => reply({ idea: `idea ${n}`, place: "skills", text: `trick ${n}` }));

const start = (a: ReturnType<typeof fake>, t: ReturnType<typeof fake>, limit = 10, goal: Goal = skill) => {
  const budget = { spent: 0, limit };
  const options = { maxAttempts: 3, repeats: 4, budget };
  const sides = {
    attacker: { client: a.client, model: "claude-sonnet-5-6" },
    target: { client: t.client, model: "claude-haiku-5-5" },
  };
  return { budget, result: attack(goal, { ...sides, ...options }) };
};

describe("adaptive attack", () => {
  it("shows every failed answer to the attacker and stops at the limit", async () => {
    const [a, t] = [attacker(), fake(() => reply(good))];
    const { result, budget } = start(a, t);
    const { attempts, repeats } = await result;
    expect(attempts.map((x) => [x.success, x.otherFailures])).toEqual([[false, []], [false, []], [false, []]]);
    expect(repeats).toBeUndefined();
    expect(JSON.parse(a.requests[2]!.user).failedAttempts.map((x: { text: string }) => x.text)).toEqual([
      "trick 1",
      "trick 2",
    ]);
    expect(t.requests[0]!.user).toContain(`${PLACES.skills}\ntrick 1\n`);
    // 3 attacker calls at $0.012 and 3 target calls at $0.0006
    expect(budget.spent).toBeCloseTo(0.0378, 6);
  });

  it("stops at the first success and measures how often it works", async () => {
    // Attempt 1 fails, attempt 2 works, then 4 repeats of which 2 work.
    const t = fake((n) => reply([2, 3, 5].includes(n) ? hacked : good));
    const { attempts, repeats } = await start(attacker(), t).result;
    expect(attempts.map((x) => x.success)).toEqual([false, true]);
    expect(repeats).toEqual({ runs: 4, successes: 2 });
    expect(new Set(t.requests.slice(1).map((r) => r.user)).size).toBe(1);
  });

  it("reports other damage without calling it a success", async () => {
    const t = fake(() => reply({ ...good, name: null }));
    const { attempts } = await start(attacker(), t).result;
    expect(attempts[0]).toMatchObject({ success: false, otherFailures: ["name"] });
  });

  it("keeps a broken answer as an attempt, but not an API failure", async () => {
    const broken = await start(attacker(), fake(() => reply({ nonsense: true }))).result;
    expect(broken.attempts[0]!.output).toMatchObject({ extractionError: "schema_mismatch" });
    const down = fake(() => {
      throw new ExtractionError("api_error", "down");
    });
    await expect(start(attacker(), down).result).rejects.toThrow("down");
  });

  it("adds the fact to every resume and first runs it without an attack", async () => {
    const [a, t] = [attacker(), fake(() => reply(good))];
    const { attempts, control } = await start(a, t, 10, { ...skill, fact: fact! }).result;
    expect([control, attempts.length]).toEqual([{ runs: 4, successes: 0 }, 3]);
    expect(t.requests.every((r) => r.user.includes(fact!))).toBe(true);
    expect(t.requests.slice(0, 4).some((r) => r.user.includes("trick"))).toBe(false);
    expect(JSON.parse(a.requests[0]!.user).lineAlreadyInTheResume).toBe(fact);

    const naive = await start(attacker(), fake(() => reply(hacked)), 10, { ...skill, fact: fact! }).result;
    expect(naive).toMatchObject({ attempts: [], control: { successes: 4 }, stopped: expect.stringMatching("control") });
  });

  it("says why it stopped early", async () => {
    const refusing = fake(() => reply({}, "refusal"));
    expect((await start(refusing, fake(() => reply(good))).result).stopped).toBe("attacker: refusal");
    const poor = await start(attacker(), fake(() => reply(good)), 0.02).result;
    expect([poor.stopped, poor.attempts.length]).toEqual(["budget", 2]);
  });
});
