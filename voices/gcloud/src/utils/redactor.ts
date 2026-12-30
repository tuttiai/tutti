import { SecretsManager } from "@tuttiai/core";

/** A private key block, whole, or from its first line to the end of the text when something cut it short. */
const PEM_BLOCK = /-----BEGIN [A-Z ]+-----[\s\S]*?(?:-----END [A-Z ]+-----|$)/g;
/** A Google OAuth access token. */
const ACCESS_TOKEN = /\bya29\.[A-Za-z0-9._-]+/g;
/** A signed JWT: the assertion sent to the token endpoint. */
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;
/** Shorter values are not worth hunting for: they would also match ordinary words. */
const MIN_SECRET_LENGTH = 8;

/** Removes every credential the voice has held from text on its way to the model. */
export interface Redactor {
  /** Remember a secret, in both its raw and its JSON-escaped form, so it is scrubbed wherever it appears. */
  add(secret: string): void;
  /** The text with every remembered secret, and anything shaped like a key, token or assertion, replaced. */
  scrub(text: string): string;
}

/**
 * A redactor that learns the key, each assertion and each access token as they appear.
 *
 * @returns The redactor.
 */
export function createRedactor(): Redactor {
  const known = new Set<string>();
  return {
    add(secret) {
      if (secret.length < MIN_SECRET_LENGTH) return;
      known.add(secret);
      known.add(JSON.stringify(secret).slice(1, -1));
    },
    scrub(text) {
      let out = text;
      for (const secret of known) out = out.split(secret).join("[REDACTED]");
      return SecretsManager.redact(out.replace(PEM_BLOCK, "[REDACTED]").replace(ACCESS_TOKEN, "[REDACTED]").replace(JWT, "[REDACTED]"));
    },
  };
}
