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
