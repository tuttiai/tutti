import type { GoogleClient } from "./client.js";

/** What both tools share: the client, where to read, and the caps. */
export interface GcloudContext {
  readonly client: GoogleClient;
  readonly project: string;
  readonly logView: string;
  /** The linked BigQuery dataset, or undefined when none is configured. */
  readonly dataset: string | undefined;
  readonly maxEntries: number;
  readonly maxRows: number;
  readonly maxWindowHours: number;
  readonly maxBytesScanned: number;
  readonly queryTimeoutMs: number;
  /** The most characters one answer holds. */
  readonly maxChars: number;
}
