import { SecretsManager } from "@tuttiai/core";
import type { Permission, Tool, Voice } from "@tuttiai/types";

import { createGoogleClient } from "./client.js";
import {
  DEFAULT_LOG_VIEW,
  DEFAULT_MAX_BYTES_SCANNED,
  DEFAULT_MAX_CHARS,
  DEFAULT_MAX_ENTRIES,
  DEFAULT_MAX_ROWS,
  DEFAULT_MAX_WINDOW_HOURS,
  DEFAULT_QUERY_TIMEOUT_MS,
  GcloudVoiceConfigSchema,
  REQUEST_TIMEOUT_MS,
  type GcloudVoiceConfig,
} from "./config-schema.js";
import type { GcloudContext } from "./context.js";
import { createTokenSource } from "./token.js";
import { createQueryLogsTool } from "./tools/query-logs.js";
import { createReadLogEntriesTool } from "./tools/read-log-entries.js";
import type { GoogleFetch } from "./utils/http.js";
import { createRedactor } from "./utils/redactor.js";

/** What {@link GcloudVoice} takes besides its configuration. */
export interface GcloudVoiceDependencies {
  /** The `fetch` to call. Defaults to the global one; tests pass a fake. */
  readonly fetch?: GoogleFetch;
  /** The clock in milliseconds, for the token's expiry. Defaults to `Date.now`; tests pass a fake. */
  readonly now?: () => number;
}

/** The context for a validated configuration, applying every default. */
function contextFor(config: GcloudVoiceConfig, dependencies: GcloudVoiceDependencies): GcloudContext {
  const redactor = createRedactor();
  const fetchImpl: GoogleFetch = dependencies.fetch ?? fetch;
  const tokens = createTokenSource({
    key_text: config.service_account_key ?? SecretsManager.optional("GCLOUD_SERVICE_ACCOUNT_KEY"),
    fetch: fetchImpl,
    timeout_ms: REQUEST_TIMEOUT_MS,
    now: dependencies.now ?? Date.now,
    redactor,
  });
  return {
    client: createGoogleClient({ tokens, fetch: fetchImpl, timeout_ms: REQUEST_TIMEOUT_MS, redactor }),
    project: config.project,
    logView: config.log_view ?? DEFAULT_LOG_VIEW,
    dataset: config.dataset,
    maxEntries: config.max_entries ?? DEFAULT_MAX_ENTRIES,
    maxRows: config.max_rows ?? DEFAULT_MAX_ROWS,
    maxWindowHours: config.max_window_hours ?? DEFAULT_MAX_WINDOW_HOURS,
    maxBytesScanned: config.max_bytes_scanned ?? DEFAULT_MAX_BYTES_SCANNED,
    queryTimeoutMs: config.query_timeout_ms ?? DEFAULT_QUERY_TIMEOUT_MS,
    maxChars: config.max_chars ?? DEFAULT_MAX_CHARS,
  };
}

/**
 * Lets an agent read Google Cloud logs, read-only, with a service account key.
 *
 * Two tools: `read_log_entries` reads one page of Cloud Logging entries in a bounded time window,
 * and `query_logs` runs one GoogleSQL SELECT over the BigQuery dataset linked to the log bucket.
 * The voice signs an RS256 assertion with `node:crypto`, exchanges it for an access token with the
 * read-only scope, and keeps the token in memory until five minutes before it expires. Only
 * `oauth2.googleapis.com`, `logging.googleapis.com` and `bigquery.googleapis.com` are ever called,
 * and no address comes from options or tool arguments. The key, the assertion and the token never
 * appear in an answer. Log content is written by whoever calls the service, so every answer says it
 * is untrusted data.
 */
export class GcloudVoice implements Voice {
  name = "gcloud";
  description = "Read Google Cloud logs read-only: Cloud Logging entries and a guarded BigQuery query over the linked log dataset";
  required_permissions: Permission[] = ["network"];
  tools: Tool[];

  /**
   * @param config - The project, the optional log view, dataset and key, and the caps. Validated
   * here too, so a caller that skipped the schema cannot pass an unknown option.
   * @param dependencies - The `fetch` and the clock.
   */
  constructor(config: GcloudVoiceConfig, dependencies: GcloudVoiceDependencies = {}) {
    const context = contextFor(GcloudVoiceConfigSchema.parse(config), dependencies);
    this.tools = [createReadLogEntriesTool(context), createQueryLogsTool(context)];
  }
}

export * from "./config-schema.js";
export { TOKEN_URI, SCOPE } from "./credentials.js";
export type { GoogleFetch } from "./utils/http.js";
export { UNTRUSTED_NOTICE } from "./utils/format.js";
