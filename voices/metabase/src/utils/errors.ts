import { SecretsManager } from "@tuttiai/core";

/** Metabase's own sentence is passed on, but never at any length. */
const MESSAGE_LIMIT = 300;
/** Metabase API keys, in case one is echoed that is not the configured key. */
const METABASE_KEY = /\bmb_[A-Za-z0-9+/=_-]{16,}/g;

/** What a tool says when no key is configured. */
export const MISSING_KEY_MESSAGE =
  "No Metabase API key is configured. Set api_key in the voice's options, or the METABASE_API_KEY environment variable. An admin creates one under Admin settings > Authentication > API keys and gives it a group that sees only what the agent needs.";

/** What a tool says when Metabase answers in a shape the voice does not read. */
export const SHAPE_MESSAGE =
  "Metabase answered in a shape this voice does not read, which may mean a Metabase version it does not support yet. Report it to the voice's maintainers.";

/**
 * Remove the key, any other Metabase key and any key `SecretsManager` knows from a sentence.
 *
 * @param text - The sentence that may carry a secret.
 * @param key - The configured API key, scrubbed whatever shape it has.
 * @returns The sentence with every secret replaced by `[REDACTED]`.
 */
export function scrubSecrets(text: string, key: string): string {
  const withoutKey = key.length > 0 ? text.split(key).join("[REDACTED]") : text;
  return SecretsManager.redact(withoutKey.replace(METABASE_KEY, "[REDACTED]"));
}

/** A refused request, reduced to what the sentence needs. */
export interface Refusal {
  readonly status: number;
  /** Metabase's own message, when it sent a readable one. */
  readonly detail: string | undefined;
}

/** The sentence for a status that has a known cause, or undefined. */
function knownCause(status: number, what: string): string | undefined {
  switch (status) {
    case 401:
      return `Metabase refused the API key (401) for ${what}. The key may have been deleted or regenerated: an admin creates a new one and replaces it in the connection.`;
    case 403:
      return `Metabase does not let this key's group reach ${what} (403). An admin grants the group access under Admin settings > Permissions, including "create queries" for native SQL; otherwise ask about something the group can see.`;
    case 404:
      return `Metabase has no ${what} (404), or the key's group cannot see it. Look the id up with list_databases, list_tables or search.`;
    case 429:
    case 503:
      return `Metabase is busy (${String(status)}) and did not answer ${what}. Try again in a minute.`;
    default:
      return undefined;
  }
}

/**
 * The sentence for a request Metabase refused, with a hint and with every secret removed.
 *
 * @param refusal - The status and Metabase's own message.
 * @param what - What was asked for, such as `table 12`.
 * @param key - The configured key, to scrub from Metabase's message.
 * @returns One sentence the model can act on.
 */
export function refusalMessage(refusal: Refusal, what: string, key: string): string {
  const known = knownCause(refusal.status, what);
  const detail = refusal.detail === undefined ? "" : scrubSecrets(refusal.detail.slice(0, MESSAGE_LIMIT), key);
  if (known !== undefined) return detail === "" ? known : `${known} Metabase said: ${detail}`;
  const said = detail === "" ? "" : `: ${detail}`;
  return `Metabase answered ${String(refusal.status)} for ${what}${said}. Try again, and report it if it repeats.`;
}

/**
 * The message a query failure carries, shortened and with every secret removed.
 *
 * @param error - Metabase's `error` field, a string or an object.
 * @param key - The configured key.
 * @returns The sentence, at most a few hundred characters.
 */
export function queryErrorText(error: unknown, key: string): string {
  if (error === undefined || error === null) return "no reason given";
  const text = typeof error === "string" ? error : JSON.stringify(error);
  return scrubSecrets(text.slice(0, MESSAGE_LIMIT * 2), key);
}
