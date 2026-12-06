import { SecretsManager } from "@tuttiai/core";

/** Shape of telegraf's `TelegramError`, read defensively. */
interface TelegramErrorShape {
  description?: string;
  code?: number;
  message?: string;
  response?: { parameters?: { retry_after?: unknown } };
  parameters?: { retry_after?: unknown };
}

/** Read Telegram's `retry_after` (seconds) from a 429 error, if reported. */
function retryAfterSeconds(err: TelegramErrorShape): number | null {
  const raw = err.response?.parameters?.retry_after ?? err.parameters?.retry_after;
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? Math.ceil(raw) : null;
}

/** Tell the caller exactly when to retry, so it waits instead of looping. */
function describeRateLimit(context: string, retryAfter: number | null): string {
  const when =
    retryAfter === null
      ? "The wait time was not reported. Wait at least 60 seconds before retrying."
      : `Do not retry for ${retryAfter} seconds.`;
  return `Telegram rate limit exceeded [429] for ${context}. ${when} Do not retry in a loop.`;
}

/**
 * Convert any error thrown by telegraf into a fix-hint-friendly string
 * for ToolResult.content. Telegraf throws `TelegramError` with
 * `description` and `code` fields; generic errors fall back to message.
 */
function describeTelegramErrorMessage(err: unknown, context: string): string {
  if (err && typeof err === "object") {
    const maybe = err as TelegramErrorShape;
    if (maybe.code === 429) return describeRateLimit(context, retryAfterSeconds(maybe));
    if (typeof maybe.description === "string") {
      const code = maybe.code !== undefined ? ` [${maybe.code}]` : "";
      const hint = /can't parse entities/i.test(maybe.description)
        ? " Fix: escape the reserved characters, or resend with escape_text set to true, or omit parse_mode to send plain text."
        : "";
      return `Telegram error${code} for ${context}: ${maybe.description}${hint}`;
    }
    if (typeof maybe.message === "string") {
      return `Telegram error for ${context}: ${maybe.message}`;
    }
  }
  return `Telegram error for ${context}: ${String(err)}`;
}

/**
 * Shorten user-facing text for log/error messages without leaking the
 * full conversation. Pure formatting — never used on input that goes
 * back to the LLM.
 */
export function truncate(text: string, max: number = 80): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1) + "…";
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
 * bot token, so a token carried in an upstream error message or in the
 * `/bot<token>/` request URL never reaches the model.
 */
export function telegramErrorMessage(
  err: unknown,
  context: string,
  secrets: readonly string[] = [],
): string {
  return SecretsManager.redact(redactKnown(describeTelegramErrorMessage(err, context), secrets));
}

/** Parse modes the Bot API accepts for formatted text. */
export type ParseMode = "MarkdownV2" | "HTML";

/**
 * Escape agent text so it is sent literally under the given parse mode.
 * MarkdownV2 reserves `_*[]()~`>#+-=|{}.!` and the backslash; HTML reserves
 * `&`, `<` and `>`. Without this, an unescaped character fails the send,
 * and text taken from untrusted content could inject formatting or links.
 */
export function escapeForParseMode(text: string, mode: ParseMode): string {
  if (mode === "HTML") {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, "\\$&");
}

/** Telegram text message limit, after entity parsing. */
export const MAX_TEXT_LENGTH = 4096;
/** Telegram media caption limit. */
export const MAX_CAPTION_LENGTH = 1024;

/**
 * Prepare outgoing text: escape it when asked, then enforce the platform
 * limit with a clear error before any API call. Escaping can lengthen the
 * text, so the check runs on the final string.
 */
export function prepareText(
  text: string,
  opts: { parse_mode?: ParseMode | undefined; escape_text?: boolean | undefined; max: number; label: string },
): { ok: true; text: string } | { ok: false; error: string } {
  const out = opts.parse_mode && opts.escape_text ? escapeForParseMode(text, opts.parse_mode) : text;
  if (out.length > opts.max) {
    return {
      ok: false,
      error: `${opts.label} is ${out.length} characters${opts.escape_text ? " after escaping" : ""}, over Telegram's limit of ${opts.max}. Shorten it or split it into several messages. Nothing was sent.`,
    };
  }
  return { ok: true, text: out };
}
