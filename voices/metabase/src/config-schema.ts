import { z } from "zod";

/** Rows a result shows when `max_rows` is not set. */
export const DEFAULT_MAX_ROWS = 100;

/** The largest `max_rows` accepted, whatever a stored document asks for. */
export const HARD_MAX_ROWS = 500;

/** How long a request to Metabase may take when `query_timeout_ms` is not set. */
export const DEFAULT_QUERY_TIMEOUT_MS = 30_000;

/** The longest `query_timeout_ms` accepted: five minutes. */
export const HARD_MAX_QUERY_TIMEOUT_MS = 300_000;

/**
 * Column-name fragments whose values are masked when `mask_columns` is not set. The agents this
 * voice serves answer questions about configuration, not about people, so a column that may hold
 * a person's details or a credential is hidden before its values reach the model.
 */
export const DEFAULT_MASK_COLUMNS: readonly string[] = Object.freeze([
  "email",
  "phone",
  "address",
  "street",
  "postcode",
  "first_name",
  "last_name",
  "iban",
  "token",
  "secret",
  "password",
  "api_key",
]);

/** True for a bare https address: no credentials in the authority, no query, no fragment. */
function isPlainHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.username === "" && parsed.password === "" && parsed.search === "" && parsed.hash === "";
  } catch {
    return false;
  }
}

/**
 * Serialisable configuration for the `metabase` voice.
 *
 * `url` and `api_key` are set by whoever deploys the agent, never by the model: no tool takes an
 * address. The `fetch` a test passes to {@link MetabaseVoice} is a test seam and is deliberately
 * not expressible here: a stored document may not name a function.
 */
export const MetabaseVoiceConfigSchema = z
  .object({
    url: z
      .string()
      .url()
      .refine(isPlainHttpsUrl, "metabase: url must be an https address with no credentials, query string or fragment")
      .describe("The Metabase instance's https address, such as https://metabase.example.com. Every request goes to <url>/api/... and nowhere else."),
    api_key: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Metabase API key, sent as the x-api-key header. Falls back to the METABASE_API_KEY environment variable. Give the key its own group that can see only what the agent needs.",
      ),
    databases: z
      .array(z.number().int().positive())
      .min(1)
      .max(100)
      .optional()
      .describe("Metabase database ids every tool is limited to. Unset, the voice reaches every database the key's group can see."),
    max_rows: z
      .number()
      .int()
      .min(1)
      .max(HARD_MAX_ROWS)
      .optional()
      .describe(`Most rows a query or saved question returns. Defaults to ${String(DEFAULT_MAX_ROWS)}; at most ${String(HARD_MAX_ROWS)}.`),
    query_timeout_ms: z
      .number()
      .int()
      .min(1_000)
      .max(HARD_MAX_QUERY_TIMEOUT_MS)
      .optional()
      .describe("How long any request to Metabase may take, queries included, before the voice gives up. Defaults to 30000."),
    mask_columns: z
      .array(z.string().trim().min(1).max(64))
      .max(100)
      .optional()
      .describe(
        "Column-name fragments, matched case-insensitively, whose values are replaced by [masked]. Defaults to email, phone, address, street, postcode, first_name, last_name, iban, token, secret, password and api_key. An empty list masks nothing.",
      ),
  })
  .strict();

/** Serialisable configuration for the `metabase` voice. */
export type MetabaseVoiceConfig = z.infer<typeof MetabaseVoiceConfigSchema>;
