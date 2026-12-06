import { SecretsManager } from "@tuttiai/core";
import { WhatsAppApiError } from "../graph-client.js";

/**
 * Convert any error thrown by the Graph client into a fix-hint-friendly
 * string for ToolResult.content. Specifically maps the 24h-window
 * error (131047) to a plain explanation, since that's the most common
 * footgun for first-time WhatsApp bot authors.
 */
function describeWhatsappErrorMessage(err: unknown, context: string): string {
  if (err instanceof WhatsAppApiError) {
    if (err.isReengagementWindowExpired) {
      return (
        "WhatsApp 24h window expired for " +
        context +
        ". Free-form replies are only allowed within 24 hours of the user's last inbound message. " +
        "Outside that window, use `send_template_message` with a pre-approved Message Template " +
        "(register one at Meta App → WhatsApp → Message Templates)."
      );
    }
    if (err.isRateLimited) {
      return `${err.message} (context: ${context}). WhatsApp is rate limiting this sender. Wait at least 60 seconds, then retry once; the API does not report an exact wait. Do not retry in a loop.`;
    }
    if (err.isAuthFailure) {
      return `${err.message} (context: ${context}). The access token is invalid or expired. Generate a new System User token and set WHATSAPP_ACCESS_TOKEN.`;
    }
    return `${err.message} (context: ${context})`;
  }
  if (err instanceof Error && /HTTP 429\b/.test(err.message)) {
    return `WhatsApp rate limit exceeded [429] for ${context}. Wait at least 60 seconds before retrying once. Do not retry in a loop.`;
  }
  if (err && typeof err === "object" && typeof (err as { message?: string }).message === "string") {
    return `WhatsApp error for ${context}: ${(err as { message: string }).message}`;
  }
  return `WhatsApp error for ${context}: ${String(err)}`;
}

/** Replace every configured credential (raw or percent-encoded) with a marker. */
function redactKnown(text: string, secrets: readonly string[]): string {
  let result = text;
  for (const secret of secrets) {
    if (secret.length < 8) continue;
    for (const form of new Set([secret, encodeURIComponent(secret)])) {
      result = result.split(form).join("[REDACTED]");
    }
  }
  return result;
}

/**
 * Describe a failure for a tool result. The text is passed through
 * `SecretsManager.redact`, and through an exact match on the configured
 * access token, verify token and app secret (Meta tokens have no stable prefix), so a token or key carried in an upstream error
 * message or request URL never reaches the model.
 */
export function whatsappErrorMessage(
  err: unknown,
  context: string,
  secrets: readonly string[] = [],
): string {
  return SecretsManager.redact(redactKnown(describeWhatsappErrorMessage(err, context), secrets));
}
