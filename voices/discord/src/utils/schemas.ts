import { z } from "zod";

/**
 * A Discord snowflake: a numeric string. Rejects anything that could alter a
 * request path or query when the ID is interpolated into a REST route.
 */
export const snowflakeSchema = z
  .string()
  .regex(/^\d{1,25}$/, "must be a numeric Discord ID (snowflake)");

/** Unicode emoji or a custom emoji written as 'name:id', capped in length. */
export const emojiSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[^\s/?#\\]+$/, "must be a unicode emoji or 'name:id', without spaces or slashes");
