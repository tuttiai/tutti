import { SecretsManager } from "@tuttiai/core";

/** Sentry's own sentence is passed on, but never at any length. */
const MESSAGE_LIMIT = 200;
/** Sentry tokens, in case one is echoed that is not the configured token. */
const SENTRY_TOKEN = /\b(?:sntrys_|sntryu_)[A-Za-z0-9+/=_-]{16,}/g;

/** What a tool says when no token is configured. */
export const MISSING_TOKEN_MESSAGE =
  "No Sentry auth token is configured. Set auth_token in the voice's options, or the SENTRY_AUTH_TOKEN environment variable. Create one under Settings > Developer Settings (an internal integration or an organisation token) with only the org:read, project:read and event:read scopes.";

/** What a tool says when Sentry answers in a shape the voice does not read. */
export const SHAPE_MESSAGE =
  "Sentry answered in a shape this voice does not read. Try again, and report it to the voice's maintainers if it repeats.";

/**
 * Remove the token, any other Sentry token and any secret `SecretsManager` knows from a sentence.
 *
 * @param text - The sentence that may carry a secret.
 * @param token - The configured token, scrubbed whatever shape it has.
 * @returns The sentence with every secret replaced by `[REDACTED]`.
 */
export function scrubSecrets(text: string, token: string): string {
  const withoutToken = token.length > 0 ? text.split(token).join("[REDACTED]") : text;
  return SecretsManager.redact(withoutToken.replace(SENTRY_TOKEN, "[REDACTED]"));
}

/** A refused request, reduced to what the sentence needs. */
export interface Refusal {
  readonly status: number;
  /** Sentry's own `detail`, when it sent a readable one. */
  readonly detail: string | undefined;
  /** Seconds from `Retry-After`, when Sentry sent one. */
  readonly retryAfter: number | undefined;
}

/** The sentence for a status that has a known cause, or undefined. */
function knownCause(refusal: Refusal, what: string): string | undefined {
  switch (refusal.status) {
    case 401:
      return `Sentry refused the auth token (401) for ${what}. It may have been revoked or expired: create a new one and replace it in the connection.`;
    case 403:
      return `Sentry does not let this token reach ${what} (403). It needs the org:read, project:read and event:read scopes, and access to that project; otherwise ask about a project it can see.`;
    case 404:
      return `Sentry has no ${what} (404), or the token cannot see it. Check the id with search_issues or list_releases.`;
    case 429: {
      const wait = refusal.retryAfter === undefined ? "a minute" : `${String(refusal.retryAfter)} seconds`;
      return `Sentry is rate limiting this token (429) and did not answer ${what}. Wait ${wait}, then try again with a narrower request.`;
    }
    default:
      return undefined;
  }
}

/**
 * The sentence for a request Sentry refused, with a hint and with every secret removed.
 *
 * @param refusal - The status and Sentry's own message.
 * @param what - What was asked for, such as `issue ES-API-3F1`.
 * @param token - The configured token, to scrub from Sentry's message.
 * @returns One short sentence the model can act on.
 */
export function refusalMessage(refusal: Refusal, what: string, token: string): string {
  const known = knownCause(refusal, what);
  const detail = refusal.detail === undefined ? "" : scrubSecrets(refusal.detail.replace(/\s+/g, " ").slice(0, MESSAGE_LIMIT), token);
  if (known !== undefined) return detail === "" ? known : `${known} Sentry said: ${detail}`;
  const said = detail === "" ? "" : `: ${detail}`;
  return `Sentry answered ${String(refusal.status)} for ${what}${said}. Try again, and report it if it repeats.`;
}
