import { createSign } from "node:crypto";

import { z } from "zod";

import type { Result } from "./utils/format.js";

/** The only address a signed assertion is ever sent to. A key naming another one is refused. */
export const TOKEN_URI = "https://oauth2.googleapis.com/token";
/** The one scope requested: read-only on top of the read-only IAM roles the account should hold. */
export const SCOPE = "https://www.googleapis.com/auth/cloud-platform.read-only";
/** How long an assertion is valid for, in seconds. */
const ASSERTION_LIFETIME_SECONDS = 3600;

const KeySchema = z.object({
  type: z.literal("service_account"),
  client_email: z.string().min(3),
  private_key: z.string().min(1),
  token_uri: z.literal(TOKEN_URI),
});

/** The fields of a service account key file the voice reads. */
export type ServiceAccountKey = z.infer<typeof KeySchema>;

/** Which fields a key failed on. Names only: the values are the secret. */
function fieldsOf(error: z.ZodError): string {
  return [...new Set(error.issues.map((issue) => issue.path.join(".") || "(whole key)"))].join(", ");
}

/**
 * Read a service account key file's JSON text. A key pasted on one line works: the PEM's line
 * breaks are `\n` escapes inside the JSON string, which `JSON.parse` turns back into breaks.
 *
 * @param text - The key file's text.
 * @returns The key, or a sentence that names the problem without echoing any of the key.
 */
export function parseKey(text: string): Result<ServiceAccountKey> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, message: "The service account key is not valid JSON. Set service_account_key to the whole text of the key file Google gave you." };
  }
  const parsed = KeySchema.safeParse(json);
  if (parsed.success) return { ok: true, data: parsed.data };
  const wrongHost = parsed.error.issues.some((issue) => issue.path[0] === "token_uri");
  const why = wrongHost ? `its token_uri must be exactly ${TOKEN_URI}, so a key that names another address is refused` : `these fields are missing or wrong: ${fieldsOf(parsed.error)}`;
  return { ok: false, message: `The service account key was refused: ${why}. Create a new JSON key for the service account.` };
}

/** One base64url segment of a JWT. */
function segment(value: Buffer | string): string {
  return Buffer.from(value).toString("base64url");
}

/**
 * Sign an RS256 assertion for the token endpoint.
 *
 * @param key - The parsed key.
 * @param nowMs - The current time in milliseconds.
 * @returns The compact JWT, or a sentence when the private key cannot sign.
 */
export function signAssertion(key: ServiceAccountKey, nowMs: number): Result<string> {
  const iat = Math.floor(nowMs / 1000);
  const claims = { iss: key.client_email, scope: SCOPE, aud: key.token_uri, iat, exp: iat + ASSERTION_LIFETIME_SECONDS };
  const unsigned = `${segment(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${segment(JSON.stringify(claims))}`;
  try {
    const signature = createSign("RSA-SHA256").update(unsigned).sign(key.private_key);
    return { ok: true, data: `${unsigned}.${segment(signature)}` };
  } catch {
    return { ok: false, message: "The service account key's private_key could not sign a request. Create a new JSON key for the service account." };
  }
}
