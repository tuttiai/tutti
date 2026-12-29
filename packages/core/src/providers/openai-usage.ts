import type { TokenUsage } from "@tuttiai/types";

/** The usage block of an OpenAI-compatible response or final stream chunk. */
export interface OpenAIStyleUsage {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  prompt_tokens_details?: { cached_tokens?: number | null } | null;
  /** OpenRouter's per-call USD cost. */
  cost?: number | null;
}

/**
 * Convert an OpenAI-compatible usage block to Tutti's. `prompt_tokens`
 * already includes cached tokens, which Tutti reports as a part of
 * `input_tokens`.
 *
 * @param usage - The usage block, absent when the server sent none.
 * @returns Tutti's token usage, zero when nothing was reported.
 */
export function toOpenAIUsage(usage: OpenAIStyleUsage | null | undefined): TokenUsage {
  const cached = usage?.prompt_tokens_details?.cached_tokens;
  return {
    input_tokens: usage?.prompt_tokens ?? 0,
    output_tokens: usage?.completion_tokens ?? 0,
    ...(typeof cached === "number" && cached > 0 && { cache_read_input_tokens: cached }),
    ...(typeof usage?.cost === "number" && { cost_usd: usage.cost }),
  };
}
