import { z } from "zod";

import type { SmartProviderConfig } from "./types.js";

/** Accepts any object exposing the `LLMProvider` call surface. */
// The cast is safe: it only reads `chat` after the typeof/null checks on `v`.
const ProviderSchema = z.custom<object>(
  (v) => typeof v === "object" && v !== null && typeof (v as { chat?: unknown }).chat === "function",
  { message: "provider must implement chat()" },
);

const RateSchema = z.number().finite().nonnegative();

const ModelTierSchema = z.object({
  tier: z.enum(["small", "medium", "large", "fallback"]),
  provider: ProviderSchema,
  model: z.string().min(1, "model must not be empty"),
  max_context: z.number().int().positive().optional(),
  pricing: z.object({ input_per_m: RateSchema, output_per_m: RateSchema }).optional(),
});

/**
 * Validation-only schema for the fields whose bad values silently corrupt
 * routing or cost maths. The public config types stay as they are, so this
 * schema is not used to derive them, and unknown keys are left alone.
 */
const ConfigSchema = z.object({
  tiers: z.array(ModelTierSchema).min(1, "SmartProvider requires at least one tier"),
  max_cost_per_run_usd: RateSchema.optional(),
});

/**
 * Throw a descriptive error when `config` carries an unusable tier or budget.
 *
 * @param config - The config handed to `new SmartProvider(...)`.
 * @throws {Error} Naming the first offending field and how to fix it.
 */
export function assertValidConfig(config: SmartProviderConfig): void {
  const parsed = ConfigSchema.safeParse(config);
  if (parsed.success) return;
  const issue = parsed.error.issues[0];
  const where = issue ? issue.path.join(".") : "config";
  const msg = issue ? issue.message : "invalid";
  throw new Error(`Invalid SmartProvider config at "${where}": ${msg}. Fix the value and construct the provider again.`);
}

/**
 * Run an observer callback without letting its failure reach the caller.
 * Telemetry hooks must never fail or reroute a model call.
 *
 * @param fn - The optional hook, bound to its owner by the caller.
 */
export function safeNotify(fn: (() => void) | undefined): void {
  try {
    fn?.();
  } catch {
    // Deliberately swallowed: a broken hook is not a reason to fail the request.
  }
}
