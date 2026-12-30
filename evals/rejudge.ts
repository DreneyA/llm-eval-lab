import type { ApiProvider, OutputFile } from "promptfoo";
import type { EvalCase } from "./dataset.ts";
import { judgePrompt } from "./judge.ts";

type Row = OutputFile["results"]["results"][number];

/** Judges a saved row again and keeps its verdict, its result and `success` consistent. */
export async function rejudgeRow(row: Row, c: EvalCase, judge: ApiProvider) {
  const checks = row.gradingResult?.componentResults ?? [];
  const check = checks.find((x) => x.assertion?.metric === "summary-faithful");
  if (!row.gradingResult || !check) return undefined;

  const output = row.response?.output as { summary?: string | null } | undefined;
  // An empty summary goes through the judge too: it fails there without an API call.
  const reply = await judge.callApi(judgePrompt(c.input, output?.summary ?? ""));
  if (reply.error) throw new Error(`${c.id}: ${reply.error}`);

  const { pass, reason } = reply.output as { pass: boolean; reason: string };
  const before = check.pass;
  Object.assign(check, { pass, reason });
  row.gradingResult.pass = checks.every((x) => x.pass);
  row.success = row.gradingResult.pass;
  return { before, after: pass, reason, usage: reply.tokenUsage, cost: reply.cost ?? 0 };
}
