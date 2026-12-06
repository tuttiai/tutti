import { createHash } from "node:crypto";
import { z } from "zod";

/** Optional input every request-creating tool accepts so a caller can pin its own key. */
export const idempotencyKeySchema = z
  .string()
  .min(1)
  .max(255)
  .optional()
  .describe(
    "Idempotency key. Omit to derive one from the tool name and arguments, so retrying the identical call can never act twice. Pass a fresh value to deliberately repeat an identical action within 24 hours.",
  );

/** Request options handed to the Stripe SDK as its final argument. */
export interface StripeRequestOptions {
  idempotencyKey: string;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Build the request options for a mutating Stripe call.
 *
 * Stripe replays the original response for a repeated key for 24 hours, so a
 * retried tool call returns the first result instead of charging twice. With
 * no explicit key the key is a hash of the tool name and its arguments.
 *
 * @param tool - Tool name, mixed into the derived key.
 * @param params - The exact arguments sent to Stripe.
 * @param explicit - A caller supplied key, used verbatim when present.
 */
export function idempotencyOptions(
  tool: string,
  params: unknown,
  explicit?: string,
): StripeRequestOptions {
  if (explicit) return { idempotencyKey: explicit };
  const digest = createHash("sha256").update(`${tool}\n${canonical(params)}`).digest("hex");
  return { idempotencyKey: `tutti-stripe-${tool}-${digest.slice(0, 48)}` };
}

const REPLAY_NOTICE =
  "\nNote: Stripe replayed an earlier response because this matched an identical request from the last 24 hours, so no new object was created or changed. To really make a second one, call again with a fresh idempotency_key.";

function isReplayed(result: unknown): boolean {
  if (result === null || typeof result !== "object") return false;
  const last = (result as { lastResponse?: unknown }).lastResponse;
  if (last === null || typeof last !== "object") return false;
  const headers = (last as { headers?: unknown }).headers;
  if (headers === null || typeof headers !== "object") return false;
  return Object.entries(headers).some(
    ([k, v]) => k.toLowerCase() === "idempotent-replayed" && String(v).toLowerCase() === "true",
  );
}

/**
 * Append a notice to a tool's success text when Stripe marked the response as
 * an idempotent replay (`Idempotent-Replayed: true` on `lastResponse.headers`).
 * Returns the text unchanged when the header is absent or unreadable.
 *
 * @param content - The normal success text.
 * @param result - The object the Stripe SDK returned.
 */
export function withReplayNotice(content: string, result: unknown): string {
  return isReplayed(result) ? content + REPLAY_NOTICE : content;
}
