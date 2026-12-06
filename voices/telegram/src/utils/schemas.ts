import { z } from "zod";

/**
 * A Telegram chat target: a numeric id (also as a string, for supergroups
 * such as -1001234567890) or a public `@channel_username`. Anything else
 * (blank, spaces, a URL) is rejected before the API call.
 */
export const chatIdSchema = z.union([
  z
    .string()
    .regex(
      /^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{3,31})$/,
      "chat_id must be a numeric id (e.g. -1001234567890) or '@channel_username'.",
    ),
  z.number().int().safe(),
]);

/** Optional flag shared by the text and caption tools. */
export const escapeTextSchema = z
  .boolean()
  .optional()
  .describe(
    "When true and parse_mode is set, reserved characters in the text are escaped so it is sent literally. Use it for text that may contain untrusted content.",
  );
