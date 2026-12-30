import { z } from "zod";

/** Entries `read_log_entries` returns when `max_entries` is not set. */
export const DEFAULT_MAX_ENTRIES = 100;
/** The largest `max_entries` accepted. */
export const HARD_MAX_ENTRIES = 500;
/** Rows `query_logs` returns when `max_rows` is not set. */
export const DEFAULT_MAX_ROWS = 100;
/** The largest `max_rows` accepted. */
export const HARD_MAX_ROWS = 500;
/** The longest time window a log read may span when `max_window_hours` is not set: one week. */
export const DEFAULT_MAX_WINDOW_HOURS = 168;
/** The longest `max_window_hours` accepted: 31 days. */
export const HARD_MAX_WINDOW_HOURS = 744;
/** The most bytes a query may scan when `max_bytes_scanned` is not set: 20 GiB. */
export const DEFAULT_MAX_BYTES_SCANNED = 21_474_836_480;
/** The largest `max_bytes_scanned` accepted: 200 GiB. */
export const HARD_MAX_BYTES_SCANNED = 214_748_364_800;
/** How long a query may run when `query_timeout_ms` is not set. */
export const DEFAULT_QUERY_TIMEOUT_MS = 30_000;
/** The longest `query_timeout_ms` accepted: five minutes. */
export const HARD_QUERY_TIMEOUT_MS = 300_000;
/** The most characters one answer holds when `max_chars` is not set. */
export const DEFAULT_MAX_CHARS = 12_000;
/** The smallest `max_chars` accepted. */
export const MIN_MAX_CHARS = 500;
/** The largest `max_chars` accepted. */
export const HARD_MAX_CHARS = 40_000;
/** The log view read when `log_view` is not set: every log in the default bucket. */
export const DEFAULT_LOG_VIEW = "locations/global/buckets/_Default/views/_AllLogs";
/** How long any one request may take before the voice stops waiting. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** A number option: an integer from one up to its hard limit. */
function limit(hard: number, describe: string): z.ZodOptional<z.ZodNumber> {
  return z.number().int().min(1).max(hard).optional().describe(describe);
}

/**
 * Serialisable configuration for the `gcloud` voice.
 *
 * Everything that picks where a request goes is set by whoever deploys the agent: no tool takes an
 * address, a project or a log view. The `fetch` a test passes to {@link GcloudVoice} is a test seam
 * and is deliberately not expressible here: a stored document may not name a function.
 */
export const GcloudVoiceConfigSchema = z
  .object({
    project: z
      .string()
      .regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/, "gcloud: project must be a Google Cloud project id such as my-project-123")
      .describe("The Google Cloud project id whose logs are read."),
    log_view: z
      .string()
      .regex(
        /^locations\/[a-z0-9-]+\/buckets\/[A-Za-z0-9_-]+\/views\/[A-Za-z0-9_-]+$/,
        "gcloud: log_view must look like locations/global/buckets/_Default/views/_AllLogs",
      )
      .optional()
      .describe(`The log view to read, as locations/<location>/buckets/<bucket>/views/<view>. Defaults to ${DEFAULT_LOG_VIEW}.`),
    dataset: z
      .string()
      .regex(/^[A-Za-z_][A-Za-z0-9_]{0,1023}$/, "gcloud: dataset must be a BigQuery dataset id")
      .optional()
      .describe("The BigQuery dataset linked to the log bucket. Without it query_logs answers that no dataset is configured."),
    service_account_key: z
      .string()
      .min(1)
      .max(20_000)
      .optional()
      .describe(
        "The service account key file's JSON text. Falls back to the GCLOUD_SERVICE_ACCOUNT_KEY environment variable. Give the account only Logs View Accessor on the view, BigQuery Job User, and BigQuery Data Viewer on the dataset.",
      ),
    max_entries: limit(HARD_MAX_ENTRIES, `Most log entries one read returns. Defaults to ${String(DEFAULT_MAX_ENTRIES)}; at most ${String(HARD_MAX_ENTRIES)}.`),
    max_rows: limit(HARD_MAX_ROWS, `Most rows one query returns. Defaults to ${String(DEFAULT_MAX_ROWS)}; at most ${String(HARD_MAX_ROWS)}.`),
    max_window_hours: limit(
      HARD_MAX_WINDOW_HOURS,
      `Longest time window one log read may span, in hours. Defaults to ${String(DEFAULT_MAX_WINDOW_HOURS)}; at most ${String(HARD_MAX_WINDOW_HOURS)}.`,
    ),
    max_bytes_scanned: limit(
      HARD_MAX_BYTES_SCANNED,
      "Most bytes one query may scan, checked by a dry run first and enforced again when it runs. Defaults to 20 GiB; at most 200 GiB.",
    ),
    query_timeout_ms: limit(HARD_QUERY_TIMEOUT_MS, `How long a query may run before the voice gives up. Defaults to ${String(DEFAULT_QUERY_TIMEOUT_MS)}; at most 300000.`),
    max_chars: z
      .number()
      .int()
      .min(MIN_MAX_CHARS)
      .max(HARD_MAX_CHARS)
      .optional()
      .describe(`Most characters any one answer holds, with a marker when more was cut. Defaults to ${String(DEFAULT_MAX_CHARS)}; between ${String(MIN_MAX_CHARS)} and ${String(HARD_MAX_CHARS)}.`),
  })
  .strict();

/** Serialisable configuration for the `gcloud` voice. */
export type GcloudVoiceConfig = z.infer<typeof GcloudVoiceConfigSchema>;
