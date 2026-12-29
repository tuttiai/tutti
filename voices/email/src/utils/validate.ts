import { z } from "zod";

/** Most recipients (to, cc and bcc together) one tool call may address. */
export const MAX_RECIPIENTS = 20;
/** Most Message-IDs accepted in a References chain. */
export const MAX_REFERENCES = 50;

const CONTROL_CHARS = /[\r\n\0]/;
const BARE_ADDRESS = /^[^\s<>@,;"()[\]\\]{1,64}@[^\s<>@,;"()[\]\\]{1,255}$/;
const NAMED_ADDRESS = /^(?:[^<>@",;\r\n\0]*|"[^"\r\n\0]*")\s*<([^\s<>@,;"()[\]\\]{1,64}@[^\s<>@,;"()[\]\\]{1,255})>$/;

/** True when a header value carries a CR, LF or NUL, the bytes header injection needs. */
export function hasHeaderBreak(value: string): boolean {
  return CONTROL_CHARS.test(value);
}

/**
 * True for exactly one mailbox: a bare `addr@host` or `Name <addr@host>`.
 * Rejects lists (commas, semicolons), control characters and anything else
 * that could smuggle a second recipient or header through one field.
 */
export function isSingleMailbox(value: string): boolean {
  const v = value.trim();
  if (v.length === 0 || v.length > 320 || hasHeaderBreak(v)) return false;
  return BARE_ADDRESS.test(v) || NAMED_ADDRESS.test(v);
}

/** One recipient field entry. */
export const mailboxSchema = z
  .string()
  .refine(isSingleMailbox, "Each recipient must be exactly one address: 'addr@host' or 'Name <addr@host>', with no commas, semicolons or line breaks.");

/** A header value that must stay on one line (subject, message ids). */
export function singleLine(schema: z.ZodString): z.ZodEffects<z.ZodString> {
  return schema.refine((v) => !hasHeaderBreak(v), "Must not contain line breaks or NUL characters.");
}

/** Normalise a string-or-array recipient field into an array. */
export function toList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Refuse a call that addresses more than {@link MAX_RECIPIENTS} people in all. */
export function checkRecipientCount(
  fields: ReadonlyArray<string | string[] | undefined>,
): string | null {
  const total = fields.reduce<number>((n, f) => n + toList(f).length, 0);
  if (total <= MAX_RECIPIENTS) return null;
  return `This call addresses ${total} recipients (to, cc and bcc together); the limit is ${MAX_RECIPIENTS}. Split it into several calls. Nothing was sent.`;
}
