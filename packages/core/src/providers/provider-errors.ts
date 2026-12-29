import { logger } from "../logger.js";
import { abortError } from "../run-abort.js";
import { SecretsManager } from "../secrets.js";
import {
  AuthenticationError,
  ContextWindowError,
  ProviderError,
  RateLimitError,
  TuttiError,
} from "../errors.js";

/** What {@link mapProviderError} needs to know about the failed call. */
export interface MapProviderErrorOptions {
  /** Provider id used in error context and logs, such as `anthropic`. */
  provider: string;
  /** Provider name used in the message, such as `Anthropic`. */
  display: string;
  /** The line logged with the failure. */
  logMessage: string;
  /** The run's signal. When it is aborted the failure is the abort, not a provider fault. */
  signal?: AbortSignal | undefined;
  /** The configured API key, redacted from the message whatever its format. */
  apiKey?: string | undefined;
}

/** Longest the runner waits on a `Retry-After`; a longer one is reported but not slept in full. */
export const MAX_RETRY_AFTER_SECONDS = 60;

const NO_STATUS_AUTH = /authentication|api[ _-]?key|auth ?token/i;
const CONTEXT_OVERFLOW =
  /prompt is too long|context[ _-]?(?:length|window)|maximum context|too many tokens|reduce the length/i;
const ABORT_NAMES = new Set(["AbortError", "APIUserAbortError"]);

/**
 * Redact a message that may hold a credential. SDK errors can embed request
 * headers or a masked-but-recognisable key, so the pattern set runs first and
 * then the configured key is removed literally, whatever its format.
 *
 * @param text - The text to clean.
 * @param apiKey - The configured API key, when known.
 * @returns The text with credentials replaced by `[REDACTED]`.
 */
export function redactProviderText(text: string, apiKey?: string): string {
  const cleaned = SecretsManager.redact(text);
  return apiKey && apiKey.length >= 8 ? cleaned.split(apiKey).join("[REDACTED]") : cleaned;
}

/**
 * Turn whatever an SDK call threw into the error a caller can act on, the
 * same way for every HTTP provider: an abort stays an abort, 401 and 403 are
 * an {@link AuthenticationError}, 429 a {@link RateLimitError} carrying
 * `Retry-After`, an oversized prompt a {@link ContextWindowError}, and the
 * rest a {@link ProviderError} with the HTTP status in its context.
 *
 * @param error - The thrown value.
 * @param options - The provider, the run's signal and the configured key.
 * @returns The error to throw. Its message never carries the API key.
 */
export function mapProviderError(error: unknown, options: MapProviderErrorOptions): Error {
  if (options.signal?.aborted) return abortError(options.signal);
  if (error instanceof TuttiError) return error;
  if (error instanceof Error && ABORT_NAMES.has(error.name)) return error;

  const status = readStatus(error);
  const raw = error instanceof Error ? error.message : String(error);
  const msg = redactProviderText(raw, options.apiKey);
  logger.error({ error: msg, provider: options.provider, status }, options.logMessage);

  if (status === 401 || status === 403 || (status === undefined && NO_STATUS_AUTH.test(raw))) {
    return new AuthenticationError(options.provider);
  }
  if (status === 429) {
    return new RateLimitError(options.provider, readRetryAfter(error));
  }
  if ((status === 400 || status === 413) && CONTEXT_OVERFLOW.test(raw)) {
    return new ContextWindowError(options.provider);
  }
  return new ProviderError(`${options.display} API error: ${msg}`, {
    provider: options.provider,
    ...(status !== undefined && { status }),
  });
}

/**
 * Whether a failed provider call is worth repeating. A rejected key, an
 * oversized prompt or any other 4xx the request itself caused fails the same
 * way every time; throttling, timeouts, 5xx and overload (529) may pass.
 *
 * @param error - The provider error.
 * @returns `false` for a fault a retry cannot fix.
 */
export function isRetryableProviderError(error: ProviderError): boolean {
  if (error instanceof AuthenticationError || error instanceof ContextWindowError) return false;
  const status = error.context["status"];
  if (typeof status !== "number") return true;
  if (status >= 400 && status < 500) return [408, 409, 425, 429].includes(status);
  return true;
}

function readStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const direct: unknown = Reflect.get(error, "status");
  if (typeof direct === "number") return direct;
  const response: unknown = Reflect.get(error, "response");
  const nested: unknown =
    typeof response === "object" && response !== null ? Reflect.get(response, "status") : undefined;
  return typeof nested === "number" ? nested : undefined;
}

function readHeader(headers: unknown, name: string): string | undefined {
  if (typeof headers !== "object" || headers === null) return undefined;
  const getter: unknown = Reflect.get(headers, "get");
  if (typeof getter === "function") {
    const value: unknown = getter.call(headers, name);
    return typeof value === "string" ? value : undefined;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name && typeof value === "string") return value;
  }
  return undefined;
}

/** Seconds to wait, from `retry-after-ms`, `retry-after` (seconds or HTTP date) or a Gemini `retryDelay`. */
function readRetryAfter(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const headers: unknown = Reflect.get(error, "headers");
  const ms = Number(readHeader(headers, "retry-after-ms"));
  if (Number.isFinite(ms) && ms > 0) return Math.ceil(ms / 1000);
  const raw = readHeader(headers, "retry-after") ?? geminiRetryDelay(error);
  if (raw === undefined) return undefined;
  const seconds = Number.parseFloat(raw);
  if (Number.isFinite(seconds)) return seconds > 0 ? Math.ceil(seconds) : undefined;
  const date = Date.parse(raw);
  return Number.isNaN(date) ? undefined : Math.max(1, Math.ceil((date - Date.now()) / 1000));
}

/** Gemini reports the wait as `RetryInfo.retryDelay`, such as `"30s"`, in `errorDetails`. */
function geminiRetryDelay(error: object): string | undefined {
  const details: unknown = Reflect.get(error, "errorDetails");
  if (!Array.isArray(details)) return undefined;
  for (const detail of details as unknown[]) {
    const delay: unknown =
      typeof detail === "object" && detail !== null ? Reflect.get(detail, "retryDelay") : undefined;
    if (typeof delay === "string") return delay;
  }
  return undefined;
}
