import { SecretsManager } from "@tuttiai/core";
/**
 * Format any error thrown by imapflow / nodemailer / mailparser into a
 * fix-hint-friendly string for ToolResult.content. Both libs throw
 * `Error` subclasses with `.message` and sometimes `.code` (e.g.
 * 'EAUTH'); generic errors fall back to message.
 */
function describeEmailErrorMessage(err: unknown, context: string): string {
  if (err && typeof err === "object") {
    const maybe = err as { code?: string; message?: string; responseCode?: number };
    const rc = maybe.responseCode;
    if (typeof rc === "number" && typeof maybe.message === "string") {
      return `Email error [SMTP ${rc}] for ${context}: ${maybe.message}. ${smtpAdvice(rc)}`;
    }
    if (typeof maybe.code === "string" && typeof maybe.message === "string") {
      return `Email error [${maybe.code}] for ${context}: ${maybe.message}`;
    }
    if (typeof maybe.message === "string") {
      return `Email error for ${context}: ${maybe.message}`;
    }
  }
  return `Email error for ${context}: ${String(err)}`;
}

/** Say whether an SMTP reply is worth retrying, so the caller does not loop. */
function smtpAdvice(responseCode: number): string {
  if (responseCode >= 400 && responseCode < 500) {
    return "This is a temporary failure (often throttling or greylisting). Wait at least 5 minutes, then retry once. Do not retry in a loop.";
  }
  if (responseCode >= 500) {
    return "This is a permanent failure. Do not retry the same message; check the address, the sender policy and the account.";
  }
  return "";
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
 * Summarise a send for the tool result, including any recipient the server
 * refused, so a partial delivery is not reported as a clean success.
 */
export function describeSendResult(
  kind: "email" | "reply",
  info: { messageId?: string; rejected?: string[] },
  recipients: string,
  extra: string = "",
): string {
  const id = info.messageId ?? "(no Message-ID returned)";
  const rejected = info.rejected ?? [];
  const base = `Sent ${kind} ${id}${extra} to ${recipients}.`;
  if (rejected.length === 0) return base;
  return `${base} The server REJECTED these recipients, so they did not receive it: ${rejected.join(", ")}.`;
}

/** Cap a snippet for tool output. Pure formatting — never echoed to the LLM as input. */
export function snippet(text: string, max: number = 200): string {
  if (!text) return "";
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1) + "…";
}

/**
 * Describe a failure for a tool result. The text is passed through
 * `SecretsManager.redact`, and through an exact match on the configured
 * IMAP and SMTP passwords, so a password or key carried in an upstream error
 * message or request URL never reaches the model.
 */
export function emailErrorMessage(
  err: unknown,
  context: string,
  secrets: readonly string[] = [],
): string {
  return SecretsManager.redact(redactKnown(describeEmailErrorMessage(err, context), secrets));
}
