import { z } from "zod";

/** A numeric tweet ID. Rejects anything that could alter a search query or request path. */
export const tweetIdSchema = z
  .string()
  .regex(/^\d{1,25}$/, "must be a numeric tweet ID");

/** A handle with an optional leading @, limited to the characters the platform allows. */
export const handleSchema = z
  .string()
  .regex(/^@?\w{1,15}$/, "must be a handle of up to 15 letters, digits or underscores");

/** Opaque pagination cursor returned by an earlier call as `next_token`. */
export const cursorSchema = z
  .string()
  .regex(/^[\w-]{1,200}$/, "must be a next_token value from an earlier result");
