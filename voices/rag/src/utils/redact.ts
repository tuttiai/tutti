import { SecretsManager } from "@tuttiai/core";

/** `scheme://user:password@host` and `scheme://user@host`, where the userinfo is a credential. */
const URL_USERINFO_RE = /(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi;

/** Drop `user:password@` from every URL in `text`. */
export function stripUrlCredentials(text: string): string {
  return text.replace(URL_USERINFO_RE, "$1");
}

/** Remove known credential shapes, and URL userinfo, from text bound for a model or a log. */
export function redactText(text: string): string {
  return SecretsManager.redact(stripUrlCredentials(text));
}

/**
 * Also remove a specific secret the caller holds, whatever shape it has.
 * Provider keys are not all covered by the pattern list, and an upstream
 * error body may echo the key it was sent.
 */
export function redactKey(text: string, key: string): string {
  const withoutKey = key.length > 0 ? text.split(key).join("[REDACTED]") : text;
  return redactText(withoutKey);
}

/** A tool failure result whose message has been redacted. */
export function toolError(message: string): { content: string; is_error: true } {
  return { content: redactText(message), is_error: true };
}
