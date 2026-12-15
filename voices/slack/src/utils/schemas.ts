import { z } from "zod";

/**
 * A channel ID (C/G/D/W prefix, upper-case alphanumerics) or a '#name'.
 * Rejects anything that is not one of the two shapes Slack accepts, so agent
 * input cannot smuggle in a user mention, a URL or extra request fields.
 */
export const channelSchema = z
  .string()
  .regex(
    /^(?:[CGDW][A-Z0-9]{1,31}|#[a-z0-9._-]{1,80})$/,
    "must be a channel ID like C0123ABCD, or a #channel-name",
  );

/** A channel ID only (no '#name'), for tools that read history. */
export const channelIdSchema = z
  .string()
  .regex(/^[CGDW][A-Z0-9]{1,31}$/, "must be a channel ID like C0123ABCD");

/** A message timestamp such as 1700000000.000100. */
export const tsSchema = z
  .string()
  .regex(/^\d{1,12}\.\d{1,9}$/, "must be a message ts like 1700000000.000100");

/** A user ID such as U0123ABCD. */
export const userIdSchema = z
  .string()
  .regex(/^[UW][A-Z0-9]{1,31}$/, "must be a user ID like U0123ABCD");

/** Opaque pagination cursor returned by an earlier call as `next_cursor`. */
export const cursorSchema = z
  .string()
  .regex(/^[A-Za-z0-9=_%+/.-]{1,500}$/, "must be a next_cursor value from an earlier result");

/** A file ID such as F0123ABCD, as shown by list_messages and get_message. */
export const fileIdSchema = z
  .string()
  .regex(/^F[A-Z0-9]{2,31}$/, "must be a file ID like F0123ABCD");
