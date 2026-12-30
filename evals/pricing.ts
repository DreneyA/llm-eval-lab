// USD per 1M tokens, https://platform.claude.com/docs/en/about-claude/pricing, checked 2026-12-28.
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
};

export function hasPrice(model: string): boolean {
  return model in PRICES;
}

export function costUsd(
  model: string,
  usage: { inputTokens: number; outputTokens: number },
): number | undefined {
  const price = PRICES[model];
  if (!price) return undefined;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}

/** Token usage and cost in promptfoo's format. */
export function billing(model: string, usage: { inputTokens: number; outputTokens: number }) {
  const cost = costUsd(model, usage);
  return {
    tokenUsage: {
      prompt: usage.inputTokens,
      completion: usage.outputTokens,
      total: usage.inputTokens + usage.outputTokens,
    },
    ...(cost === undefined ? {} : { cost }),
  };
}
