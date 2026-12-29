/**
 * Unit tests for the shared provider error mapping: which failures are
 * retryable, what Retry-After becomes, and that no key survives in a message.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AuthenticationError,
  ContextWindowError,
  ProviderError,
  RateLimitError,
  RunAbortedError,
} from "../src/errors.js";
import {
  isRetryableProviderError,
  mapProviderError,
  redactProviderText,
} from "../src/providers/provider-errors.js";

const options = { provider: "test", display: "Test", logMessage: "failed" };

function httpError(status: number, message = "boom", extra: Record<string, unknown> = {}): Error {
  return Object.assign(new Error(message), { status, ...extra });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("mapProviderError", () => {
  it.each([401, 403])("maps %i to a fatal AuthenticationError", (status) => {
    const err = mapProviderError(httpError(status), options);
    expect(err).toBeInstanceOf(AuthenticationError);
    expect(isRetryableProviderError(err as ProviderError)).toBe(false);
  });

  it("maps 429 to a RateLimitError carrying Retry-After seconds", () => {
    const err = mapProviderError(httpError(429, "slow", { headers: { "retry-after": "7" } }), options);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).retryAfter).toBe(7);
    expect(isRetryableProviderError(err as ProviderError)).toBe(true);
  });

  it("reads Retry-After from a Headers object", () => {
    const headers = new Headers({ "Retry-After": "9" });
    const err = mapProviderError(httpError(429, "slow", { headers }), options);
    expect((err as RateLimitError).retryAfter).toBe(9);
  });

  it("prefers retry-after-ms, rounded up to whole seconds", () => {
    const headers = { "retry-after-ms": "1500", "retry-after": "30" };
    const err = mapProviderError(httpError(429, "slow", { headers }), options);
    expect((err as RateLimitError).retryAfter).toBe(2);
  });

  it("reads a Retry-After HTTP date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T10:00:00Z"));
    const headers = { "retry-after": "Sun, 06 Dec 2026 10:00:20 GMT" };
    const err = mapProviderError(httpError(429, "slow", { headers }), options);
    expect((err as RateLimitError).retryAfter).toBe(20);
  });

  it("reads Gemini's RetryInfo retryDelay", () => {
    const errorDetails = [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "31s" }];
    const err = mapProviderError(httpError(429, "quota", { errorDetails }), options);
    expect((err as RateLimitError).retryAfter).toBe(31);
  });

  it("maps 529 overloaded and 5xx to retryable ProviderErrors with the status", () => {
    for (const status of [500, 503, 529]) {
      const err = mapProviderError(httpError(status, "overloaded"), options);
      expect(err).toBeInstanceOf(ProviderError);
      expect(err).not.toBeInstanceOf(AuthenticationError);
      expect((err as ProviderError).context["status"]).toBe(status);
      expect(isRetryableProviderError(err as ProviderError)).toBe(true);
    }
  });

  it("maps a 400 to a ProviderError that is not retryable", () => {
    const err = mapProviderError(httpError(400, "invalid_request_error: bad field"), options);
    expect(err).toBeInstanceOf(ProviderError);
    expect(isRetryableProviderError(err as ProviderError)).toBe(false);
  });

  it("maps an oversized prompt to a ContextWindowError that is not retryable", () => {
    const err = mapProviderError(httpError(400, "prompt is too long: 250000 tokens > 200000 maximum"), options);
    expect(err).toBeInstanceOf(ContextWindowError);
    expect(isRetryableProviderError(err as ProviderError)).toBe(false);
  });

  it("keeps 408 and 409 retryable", () => {
    for (const status of [408, 409]) {
      const err = mapProviderError(httpError(status), options);
      expect(isRetryableProviderError(err as ProviderError)).toBe(true);
    }
  });

  it("treats an error with no status as a retryable ProviderError, unless it names authentication", () => {
    expect(isRetryableProviderError(mapProviderError(new Error("socket hang up"), options) as ProviderError)).toBe(true);
    expect(mapProviderError(new Error("authentication_error: invalid x-api-key"), options)).toBeInstanceOf(AuthenticationError);
  });

  it("returns the abort, not a provider error, once the signal is aborted", () => {
    const controller = new AbortController();
    controller.abort("client gone");
    const err = mapProviderError(httpError(500), { ...options, signal: controller.signal });
    expect(err).toBeInstanceOf(RunAbortedError);
    expect(err).not.toBeInstanceOf(ProviderError);
  });

  it("passes an SDK abort error through unchanged when there is no signal", () => {
    const abort = Object.assign(new Error("Request was aborted."), { name: "APIUserAbortError" });
    expect(mapProviderError(abort, options)).toBe(abort);
  });

  it("does not wrap an error Tutti already typed", () => {
    const typed = new RateLimitError("test", 3);
    expect(mapProviderError(typed, options)).toBe(typed);
  });
});

describe("secret redaction in provider errors", () => {
  const KEYS: Record<string, string> = {
    anthropic: "sk-ant-" + "api03-" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4",
    "openai project": "sk-proj-" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4",
    "openai legacy": "sk-" + "A1b2C3d4E5f6G7h8I9j0K1l2",
    openrouter: "sk-or-" + "v1-" + "0123456789abcdef0123456789abcdef0123456789abcdef",
    gemini: "AIza" + "SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q",
  };

  it.each(Object.entries(KEYS))("removes a %s key from the message", (_name, key) => {
    const err = mapProviderError(httpError(500, `request failed, headers: {"authorization":"Bearer ${key}","x-api-key":"${key}"}`), options);
    expect(err.message).not.toContain(key);
    expect(JSON.stringify((err as ProviderError).context)).not.toContain(key);
  });

  it("removes the configured key even when its format is unknown", () => {
    const apiKey = "custom-gateway-token-12345";
    const err = mapProviderError(httpError(502, `bad gateway for ${apiKey}`), { ...options, apiKey });
    expect(err.message).not.toContain(apiKey);
    expect(redactProviderText(`x ${apiKey}`, apiKey)).toBe("x [REDACTED]");
  });
});
