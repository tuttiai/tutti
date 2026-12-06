import { SecretsManager } from "@tuttiai/core";
/** Format a number with commas (e.g. 12345 → "12,345"). */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** Truncate a string to a max length, appending "..." if cut. */
export function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max - 3) + "...";
}

/** Build a clickable Discord message permalink. */
export function messageUrl(
  guild_id: string | null | undefined,
  channel_id: string,
  message_id: string,
): string {
  const scope = guild_id ?? "@me";
  return `https://discord.com/channels/${scope}/${channel_id}/${message_id}`;
}

/** Seconds until a rate limit lifts, from discord.js's RateLimitError (ms) or a raw 429 body (s). */
function retrySeconds(e: {
  rawError?: { retry_after?: number };
  retryAfter?: number;
  timeToReset?: number;
}): number | null {
  const ms = typeof e.timeToReset === "number" ? e.timeToReset : e.retryAfter;
  if (typeof ms === "number" && Number.isFinite(ms) && ms >= 0) return ms / 1000;
  const raw = e.rawError?.retry_after;
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : null;
}

/** Tell the caller when a rate limit lifts, so it waits instead of retrying in a loop. */
function describeRateLimit(prefix: string, where: string, seconds: number | null): string {
  if (seconds === null) {
    return `${prefix}Discord rate limit exceeded${where}.\nThe reset time was not reported. Wait at least 60 seconds before retrying.`;
  }
  return `${prefix}Discord rate limit exceeded${where}.\nRetry after ${Math.ceil(seconds)} seconds. Do not retry before then.`;
}

/**
 * Format a discord.js error into a descriptive, user-fixable message.
 * The library throws `DiscordAPIError` with a numeric `code` and `status`.
 */
function describeDiscordErrorMessage(error: unknown, context?: string): string {
  const where = context ? ` for ${context}` : "";
  if (error instanceof Error) {
    const e = error as {
      code?: number | string;
      status?: number;
      rawError?: { message?: string; retry_after?: number };
      retryAfter?: number;
      timeToReset?: number;
    };
    const status = e.status;
    const statusPrefix = status ? `[${status}] ` : "";

    if (status === 401) {
      return `${statusPrefix}Discord authentication failed${where}.\nCheck that DISCORD_BOT_TOKEN is set and the bot user has not been revoked.`;
    }
    if (status === 403) {
      return `${statusPrefix}Discord forbade the request${where}.\nThe bot likely lacks permissions in that channel/guild, or the required Gateway Intent (Guilds / GuildMessages / GuildMembers / MessageContent) is disabled.`;
    }
    if (status === 404) {
      return `${statusPrefix}Not found${where}.\nThe channel, message, user or guild id is wrong, the resource was deleted, or the bot isn't in that guild.`;
    }
    if (status === 429 || typeof e.timeToReset === "number") {
      return describeRateLimit(statusPrefix, where, retrySeconds(e));
    }

    const detail = e.rawError?.message;
    const base = detail ? `${error.message}: ${detail}` : error.message;
    return `${statusPrefix}Discord API error${where}: ${base}`;
  }
  return String(error);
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

/** Discord bot tokens: base64 user id, a 6 character timestamp, then the HMAC. */
function redactDiscordTokens(text: string): string {
  return text.replace(/[MNO][A-Za-z\d_-]{23,27}\.[\w-]{6}\.[\w-]{27,}/g, "[REDACTED]");
}

/**
 * Describe a failure for a tool result. The text is passed through
 * `SecretsManager.redact`, a Discord token pattern (which `SecretsManager`
 * lacks) and an exact match on the configured token, so a token carried in an
 * upstream error message or request URL never reaches the model.
 */
export function discordErrorMessage(
  error: unknown,
  context?: string,
  secrets: readonly string[] = [],
): string {
  return SecretsManager.redact(redactDiscordTokens(redactKnown(describeDiscordErrorMessage(error, context), secrets)));
}
