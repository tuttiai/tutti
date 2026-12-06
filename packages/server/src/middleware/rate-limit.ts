import type { FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";

import type { RateLimitConfig } from "../config.js";
import { extractBearer, timingSafeEqual } from "./auth.js";

/** Default rate-limit: 60 requests per minute per API key. */
const DEFAULT_RATE_LIMIT: RateLimitConfig = {
  max: 60,
  timeWindow: "1 minute",
};

/**
 * Register the `@fastify/rate-limit` plugin.
 *
 * Requests that present the configured API key are bucketed by that key.
 * Every other request is bucketed by client IP, so guessing the key with a
 * fresh token each time does not earn a fresh allowance.
 * When the limit is exceeded the client receives a 429 with
 * `{ error: "rate_limit_exceeded", retry_after_ms }`.
 *
 * @param app    - Fastify instance.
 * @param config - Caller-supplied limit, or `undefined` to use defaults.
 * @param apiKey - The server's API key, when one is configured.
 */
export async function registerRateLimit(
  app: FastifyInstance,
  config: RateLimitConfig | undefined,
  apiKey?: string,
): Promise<void> {
  const { max, timeWindow } = config ?? DEFAULT_RATE_LIMIT;

  await app.register(rateLimit, {
    // Mounted below as an app-level hook instead. The plugin's own global
    // mode adds a route-level hook, which Fastify runs after the auth hook,
    // so a rejected request was never counted and a key could be guessed
    // without limit.
    global: false,
    max,
    timeWindow,
    keyGenerator: (request) => {
      const token = extractBearer(
        typeof request.headers["authorization"] === "string"
          ? request.headers["authorization"]
          : undefined,
      );
      return token !== undefined && apiKey !== undefined && timingSafeEqual(token, apiKey)
        ? token
        : request.ip;
    },
    // Don't rate-limit the health endpoint.
    allowList: (request) => request.url === "/health",
  });
  app.addHook("onRequest", app.rateLimit());
}
