import { z } from "zod";

/** Characters a result shows when `max_chars` is not set. */
export const DEFAULT_MAX_CHARS = 6000;

/** The smallest `max_chars` accepted: below this a result cannot hold its own truncation marker and a line. */
export const MIN_MAX_CHARS = 500;

/** The largest `max_chars` accepted, whatever a stored document asks for. */
export const HARD_MAX_CHARS = 20_000;

/** How long one request to Sentry may take. Not an option: a slow Sentry is reported, not waited for. */
export const REQUEST_TIMEOUT_MS = 20_000;

/** A Sentry organisation or project slug: letters, digits, hyphen, underscore. Never a path. */
export const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

/** True for a bare https origin: no credentials, no query, no fragment, no path, and not a loopback, private or literal-IP host. */
function isPlainHttpsOrigin(value: string): boolean {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    const isIpLiteral = /^[\d.]+$/.test(host) || host.includes(":");
    const isLocal = host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal");
    return (
      parsed.protocol === "https:" &&
      parsed.username === "" &&
      parsed.password === "" &&
      parsed.search === "" &&
      parsed.hash === "" &&
      parsed.pathname === "/" &&
      !isIpLiteral &&
      !isLocal
    );
  } catch {
    return false;
  }
}

/**
 * Serialisable configuration for the `sentry` voice.
 *
 * `base_url`, `org` and `auth_token` are set by whoever deploys the agent, never by the model: no
 * tool takes an address, an organisation or a credential. The `fetch` a test passes to
 * {@link SentryVoice} is a test seam and is deliberately not expressible here: a stored document
 * may not name a function.
 */
export const SentryVoiceConfigSchema = z
  .object({
    base_url: z
      .string()
      .url()
      .refine(isPlainHttpsOrigin, "sentry: base_url must be a bare https origin such as https://de.sentry.io, with no credentials, path, query string or fragment, and not an IP address or local host")
      .describe("The Sentry region's https origin, such as https://de.sentry.io. Every request goes to <base_url>/api/0/... and nowhere else."),
    org: z
      .string()
      .regex(SLUG_PATTERN, "sentry: org must be an organisation slug such as sous-lw")
      .describe("The Sentry organisation slug, such as sous-lw."),
    auth_token: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Sentry auth token, sent as a Bearer token. Falls back to the SENTRY_AUTH_TOKEN environment variable. Give it only the org:read, project:read and event:read scopes.",
      ),
    projects: z
      .array(z.string().regex(SLUG_PATTERN, "sentry: projects must be project slugs"))
      .min(1)
      .max(100)
      .optional()
      .describe("Project slugs every tool is limited to. Unset, the voice reaches every project the token can see."),
    environment: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .describe("Default environment filter for search_issues, such as production. A call can override it."),
    max_chars: z
      .number()
      .int()
      .min(MIN_MAX_CHARS)
      .max(HARD_MAX_CHARS)
      .optional()
      .describe(`Most characters any one result holds, with a marker when more was cut. Defaults to ${String(DEFAULT_MAX_CHARS)}; between ${String(MIN_MAX_CHARS)} and ${String(HARD_MAX_CHARS)}.`),
  })
  .strict();

/** Serialisable configuration for the `sentry` voice. */
export type SentryVoiceConfig = z.infer<typeof SentryVoiceConfigSchema>;
