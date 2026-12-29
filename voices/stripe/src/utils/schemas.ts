import { z } from "zod";

/** Stripe's maximum amount in the smallest currency unit (eight digits). */
export const MAX_MINOR_AMOUNT = 99_999_999;

/** Currencies Stripe expresses with three decimals; amounts must be a multiple of 10. */
export const THREE_DECIMAL = new Set(["BHD", "JOD", "KWD", "OMR", "TND"]);

/** Metadata within Stripe's limits: 50 keys, keys to 40 characters, values to 500. */
export const metadataSchema = z
  .record(z.string().min(1).max(40), z.string().max(500))
  .refine((m) => Object.keys(m).length <= 50, { message: "At most 50 metadata keys." });

/** Whole minor-unit amount, positive, no larger than Stripe accepts. */
export const minorAmount = z.number().int().max(MAX_MINOR_AMOUNT);
