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

/**
 * Extract the tweet ID from a twitter.com or x.com status URL.
 * Returns null if the URL is not recognisable as a tweet permalink.
 */
export function extractTweetId(url: string): string | null {
  const match = /^https?:\/\/(?:(?:www|mobile)\.)?(?:twitter\.com|x\.com)\/[^/]+\/status\/(\d+)/i.exec(url);
  return match?.[1] ?? null;
}

/** Build a public permalink for a tweet given its ID. */
export function tweetUrl(id: string): string {
  return `https://x.com/i/web/status/${id}`;
}

interface RateLimitInfo {
  reset?: number;
}

/** Read the reset time (epoch seconds) from a rate-limit object or response headers. */
function resetSeconds(err: { rateLimit?: RateLimitInfo; headers?: Record<string, unknown> }): number | null {
  const fromObject = err.rateLimit?.reset;
  if (typeof fromObject === "number" && Number.isFinite(fromObject)) return fromObject;
  const header = err.headers?.["x-rate-limit-reset"];
  const parsed = typeof header === "string" || typeof header === "number" ? Number(header) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

/** Describe when a rate limit lifts, so the caller waits instead of retrying in a loop. */
function describeRateLimit(prefix: string, where: string, reset: number | null): string {
  if (reset === null) {
    return `${prefix}Twitter rate limit exceeded${where}.\nThe reset time was not reported. Wait at least 15 minutes before retrying, or use a higher tier of the X API.`;
  }
  const waitSeconds = Math.max(0, Math.ceil(reset - Date.now() / 1000));
  const at = new Date(reset * 1000).toISOString();
  return `${prefix}Twitter rate limit exceeded${where}.\nThe limit resets at ${at} (in ${waitSeconds} seconds). Do not retry before then.`;
}

/**
 * Format a Twitter API error into a descriptive, user-fixable message.
 * Uses the HTTP status code if present on the error object.
 */
function describeTwErrorMessage(error: unknown, context?: string): string {
  const where = context ? ` for ${context}` : "";
  if (error instanceof Error) {
    // Shape of twitter-api-v2's ApiResponseError, read defensively below.
    const err = error as {
      code?: number;
      data?: { title?: string; detail?: string };
      rateLimit?: RateLimitInfo;
      headers?: Record<string, unknown>;
    };
    const status = err.code;
    const statusPrefix = status ? `[${status}] ` : "";

    if (status === 401) {
      return `${statusPrefix}Twitter authentication failed${where}.\nCheck TWITTER_BEARER_TOKEN (read) or TWITTER_API_KEY/SECRET + TWITTER_ACCESS_TOKEN/SECRET (write) in your .env.`;
    }
    if (status === 403) {
      return `${statusPrefix}Twitter forbade the request${where}.\nYour app may lack the required scope (tweet.write, users.read, etc.) or the account is suspended.`;
    }
    if (status === 404) {
      return `${statusPrefix}Not found${where}.\nThe tweet or user may have been deleted, or the ID/handle is wrong.`;
    }
    if (status === 429) {
      return describeRateLimit(statusPrefix, where, resetSeconds(err));
    }

    const detail = err.data?.detail ?? err.data?.title;
    const base = detail ? `${error.message}: ${detail}` : error.message;
    return `${statusPrefix}Twitter API error${where}: ${base}`;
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

/**
 * Describe a failure for a tool result. The text is passed through
 * `SecretsManager.redact`, and through an exact match on the configured
 * credentials (which have no recognisable prefix), so a token or key carried
 * in an upstream error message or request URL never reaches the model.
 */
export function twErrorMessage(
  error: unknown,
  context?: string,
  secrets: readonly string[] = [],
): string {
  return SecretsManager.redact(redactKnown(describeTwErrorMessage(error, context), secrets));
}
