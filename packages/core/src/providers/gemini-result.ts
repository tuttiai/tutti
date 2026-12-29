import type { StopReason, TokenUsage } from "@tuttiai/types";

/** The usage fields Gemini reports on a response. */
export interface GeminiUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  cachedContentTokenCount?: number;
}

/**
 * Convert Gemini's usage metadata to Tutti's. `promptTokenCount` already
 * includes cached content, which is reported as a part of `input_tokens`.
 *
 * @param usage - The response's `usageMetadata`, absent when none was sent.
 * @returns Tutti's token usage, zero when nothing was reported.
 */
export function toGeminiUsage(usage: GeminiUsage | undefined): TokenUsage {
  const cached = usage?.cachedContentTokenCount;
  return {
    input_tokens: usage?.promptTokenCount ?? 0,
    output_tokens: usage?.candidatesTokenCount ?? 0,
    ...(typeof cached === "number" && cached > 0 && { cache_read_input_tokens: cached }),
  };
}

/**
 * Map a candidate's finish reason to a stop reason. A function call wins,
 * because Gemini finishes those with `STOP`; `MAX_TOKENS` is the one reason
 * the runner must see, since the reply was cut short.
 *
 * @param finishReason - The candidate's `finishReason`.
 * @param hasToolCalls - Whether the reply contained a function call.
 * @returns The stop reason.
 */
export function toGeminiStopReason(finishReason: string | undefined, hasToolCalls: boolean): StopReason {
  if (hasToolCalls) return "tool_use";
  return finishReason === "MAX_TOKENS" ? "max_tokens" : "end_turn";
}
