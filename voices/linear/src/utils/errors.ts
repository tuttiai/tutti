import { SecretsManager } from "@tuttiai/core";

/** Linear's own sentence is passed on, but never at any length. */
const MESSAGE_LIMIT = 300;
/** Personal API keys and OAuth tokens, in case one is echoed that is not the configured key. */
const LINEAR_SECRET = /\blin_(?:api|oauth)_[A-Za-z0-9]{20,}/g;

/**
 * Remove the key, any other Linear secret and any key `SecretsManager` knows from a sentence.
 *
 * @param text - The sentence that may carry a secret.
 * @param key - The configured API key, scrubbed whatever shape it has.
 * @returns The sentence with every secret replaced by `[REDACTED]`.
 */
export function scrubSecrets(text: string, key: string): string {
  const withoutKey = key.length > 0 ? text.split(key).join("[REDACTED]") : text;
  return SecretsManager.redact(withoutKey.replace(LINEAR_SECRET, "[REDACTED]"));
}

/** One entry of a GraphQL `errors` array, reduced to what the hint needs. */
export interface GraphqlIssue {
  readonly message: string;
  readonly code: string | undefined;
}

/** What Linear answered when it refused a call. */
export interface LinearRefusal {
  readonly status: number;
  readonly retryAfter: string | null;
  readonly issues: readonly GraphqlIssue[];
}

/** The sentence for a voice given no key and finding no LINEAR_API_KEY either. */
export const MISSING_KEY_MESSAGE =
  "The Linear voice is not configured. Pass `api_key`, or set LINEAR_API_KEY, to a personal API key from Linear: Settings, Security & access, Personal API keys.";

/** Whether any error in the refusal carries one of these codes, compared case-insensitively. */
function hasCode(refusal: LinearRefusal, ...codes: string[]): boolean {
  return refusal.issues.some((issue) => issue.code !== undefined && codes.includes(issue.code.toUpperCase().replaceAll(" ", "_")));
}

/** The fix for a refusal, keyed by Linear's error code first and the HTTP status second. */
function hintFor(refusal: LinearRefusal): string {
  const { status } = refusal;
  if (status === 429 || hasCode(refusal, "RATELIMITED")) {
    const wait = refusal.retryAfter === null ? "a minute" : `${refusal.retryAfter} seconds`;
    return `Linear's rate limit was reached. Wait ${wait} and try again, and make fewer calls.`;
  }
  if (status === 401 || hasCode(refusal, "AUTHENTICATION_ERROR")) {
    return "Linear refused the API key. Set api_key, or LINEAR_API_KEY, to a current personal API key (Settings, Security & access); send it as is, without a Bearer prefix.";
  }
  if (status === 403 || hasCode(refusal, "FORBIDDEN")) {
    return "The API key's user may not do this. Add that user to the team, or give the key the scope the call needs.";
  }
  if (status >= 500) return `Linear is having trouble (${status}). Try again shortly; if it persists, see https://linearstatus.com.`;
  if (status === 400 || refusal.issues.length > 0) {
    return "Linear rejected the request. Check the identifiers, names and values passed.";
  }
  return `Linear answered ${status}.`;
}

/** Linear's own sentences, shortened and scrubbed, or nothing when it sent none. */
function saidBy(refusal: LinearRefusal, key: string): string {
  const said = refusal.issues.map((issue) => issue.message).join("; ");
  return said.length === 0 ? "" : `: ${scrubSecrets(said, key).slice(0, MESSAGE_LIMIT)}`;
}

/**
 * The sentence handed to the model for a refusal: the fix, where it happened, and Linear's own
 * words, with every secret scrubbed.
 *
 * @param refusal - What Linear answered.
 * @param what - What the call was about, such as `issue PAT-123`.
 * @param key - The configured API key, scrubbed from Linear's words.
 * @returns The sentence.
 */
export function refusalMessage(refusal: LinearRefusal, what: string, key: string): string {
  return `${hintFor(refusal)} (${what}${saidBy(refusal, key)})`;
}
