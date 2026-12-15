import { z } from "zod";

/** Download size the voice allows when `max_file_bytes` is not set: 10 MiB. */
export const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024;

/** The largest `max_file_bytes` accepted, whatever a stored document asks for: 25 MiB. */
export const HARD_MAX_FILE_BYTES = 25 * 1024 * 1024;

/**
 * Serialisable configuration for the `slack` voice.
 *
 * `clientFactory` on {@link SlackVoiceOptions} is a test seam and is
 * deliberately not expressible here: a stored document may not name a
 * function.
 */
export const SlackVoiceConfigSchema = z
  .object({
    token: z
      .string()
      .min(1)
      .optional()
      .describe("Slack bot token (xoxb-...). Falls back to the SLACK_BOT_TOKEN environment variable."),
    files_dir: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Directory get_file also saves downloads in, as <files_dir>/slack/<file id>-<name>, so another voice (Linear upload_file) can attach them without the bytes passing through the model. Needs the filesystem permission. Leave unset to save nothing.",
      ),
    max_file_bytes: z
      .number()
      .int()
      .min(1)
      .max(HARD_MAX_FILE_BYTES)
      .optional()
      .describe("Largest file get_file downloads, in bytes. Defaults to 10 MiB; at most 25 MiB."),
  })
  .strict();

/** Serialisable configuration for the `slack` voice. */
export type SlackVoiceConfig = z.infer<typeof SlackVoiceConfigSchema>;
