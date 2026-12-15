import { z } from "zod";

/** Upload size the voice allows when `max_upload_bytes` is not set: 20 MiB. */
export const DEFAULT_MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** The largest `max_upload_bytes` accepted, whatever a stored document asks for: 100 MiB. */
export const HARD_MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

/**
 * Serialisable configuration for the `linear` voice.
 *
 * The `fetch` a test passes to {@link LinearVoice} is a test seam and is deliberately not
 * expressible here: a stored document may not name a function.
 */
export const LinearVoiceConfigSchema = z
  .object({
    api_key: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Linear personal API key (lin_api_...). Falls back to the LINEAR_API_KEY environment variable. The voice acts as the user who created the key, so use a dedicated support user.",
      ),
    files_dir: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Directory upload_file may read from. A path outside it, by traversal or symlink, is refused. Leave unset to disable upload_file.",
      ),
    max_upload_bytes: z
      .number()
      .int()
      .min(1)
      .max(HARD_MAX_UPLOAD_BYTES)
      .optional()
      .describe("Largest file upload_file sends, in bytes. Defaults to 20 MiB; at most 100 MiB."),
  })
  .strict();

/** Serialisable configuration for the `linear` voice. */
export type LinearVoiceConfig = z.infer<typeof LinearVoiceConfigSchema>;
