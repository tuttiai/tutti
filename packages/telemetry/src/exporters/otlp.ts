import { JsonTraceSerializer } from "@opentelemetry/otlp-transformer";

import { sanitiseSpan } from "../redact.js";
import type { TuttiSpan } from "../types.js";
import { resolveSpanNaming, type SpanNamingMode } from "../semconv/mode.js";
import type { SpanNamingStrategy } from "../semconv/naming.js";
import { tuttiSpanToReadableSpan } from "./otlp-adapter.js";
import type { SpanExporter } from "./types.js";

/** Default flush cadence when no spans hit the size threshold. */
const DEFAULT_FLUSH_INTERVAL_MS = 5_000;
/** Default batch size threshold that triggers an immediate flush. */
const DEFAULT_BATCH_SIZE = 100;
/** Maximum POST attempts per batch before the batch is dropped. */
const MAX_RETRIES = 3;
/** Default cap on spans held in memory while the collector is slow or down. */
const DEFAULT_MAX_BUFFERED_SPANS = 10_000;
/** Default time one POST may take before it is aborted and counted as a failed attempt. */
const DEFAULT_TIMEOUT_MS = 10_000;
/** 4xx statuses worth retrying: the request is fine, the collector is busy. */
const RETRYABLE_CLIENT_STATUSES = new Set([408, 429]);

/** Construction options for {@link OTLPExporter}. */
export interface OTLPExporterOptions {
  /**
   * Full URL of the OTLP/HTTP traces endpoint. Standard collectors expose
   * this at `http://<host>:4318/v1/traces`. Vendors (Jaeger, Datadog,
   * Honeycomb) use their own hostnames and require a header — see {@link headers}.
   */
  endpoint: string;
  /** Headers added to every POST — typically auth tokens (`x-honeycomb-team`, etc.). */
  headers?: Record<string, string>;
  /** Override the default 5,000 ms flush cadence. Mainly useful in tests. */
  flushIntervalMs?: number;
  /** Override the default 100-span batch size. */
  maxBatchSize?: number;
  /**
   * Per-request timeout in milliseconds. A POST still running after this is
   * aborted and handled like any other failed attempt (retried, then
   * reported through {@link onError}). Defaults to 10,000.
   */
  timeoutMs?: number;
  /**
   * Maximum spans held in memory awaiting a send. When a slow or
   * unreachable collector lets the buffer reach this size, the oldest spans
   * are dropped and reported through {@link onError}. Defaults to 10,000.
   */
  maxBufferedSpans?: number;
  /**
   * Optional logger for exporter failures. The exporter never throws;
   * callers that want visibility into dropped batches pass a logger here.
   */
  onError?: (err: unknown, attempt: number) => void;
  /**
   * Span-naming convention to export with. `"legacy"` (the default) sends
   * today's names and attributes unchanged. `"genai"` sends the
   * OpenTelemetry GenAI semantic-convention names (`invoke_agent {agent}`,
   * `chat {model}`, `execute_tool {tool}`) and `gen_ai.*` attributes, and
   * leaves tool input and output out; see {@link genAiSpanNaming}. Only the
   * exported copy changes: in-process span names stay as they are. Any
   * other value makes the constructor throw.
   */
  semconv?: SpanNamingMode;
}

/** Reject any endpoint that is not plain http(s), such as `file:`, `data:` or `javascript:`. */
function assertHttpEndpoint(endpoint: string): void {
  let protocol: string;
  try {
    protocol = new URL(endpoint).protocol;
  } catch {
    throw new Error("OTLPExporter: endpoint is not a valid URL, expected http(s)://host/v1/traces");
  }
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error(
      `OTLPExporter: endpoint scheme "${protocol}" is not allowed, use http: or https:`,
    );
  }
}

/* ------------------------------------------------------------------ */
/*  Exporter                                                           */
/* ------------------------------------------------------------------ */

/**
 * Buffered, retry-aware OTLP/HTTP JSON exporter.
 *
 * Closed spans are queued in an in-memory buffer that flushes when:
 *   1. the buffer hits {@link OTLPExporterOptions.maxBatchSize} (default 100), or
 *   2. {@link OTLPExporterOptions.flushIntervalMs} elapses (default 5 s).
 *
 * Failed POSTs are retried up to {@link MAX_RETRIES} times with exponential
 * backoff. After the last failure the batch is silently dropped — exporter
 * failures must never bubble into the agent loop. Pass `onError` to surface
 * drops to your own logger.
 *
 * Running spans (status `"running"`) are ignored — only ended spans carry
 * meaningful duration / status / attribute data.
 */
export class OTLPExporter implements SpanExporter {
  private buffer: TuttiSpan[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;
  private inFlight: Promise<void> | undefined;
  private shuttingDown = false;
  /** Auth headers live in a true private field, so logging or serialising the exporter cannot show them. */
  readonly #headers: Readonly<Record<string, string>>;
  private readonly opts: Omit<OTLPExporterOptions, "headers">;
  private readonly naming: SpanNamingStrategy;

  /**
   * @throws {Error} When `endpoint` is not an `http:` or `https:` URL. The
   *   message names the scheme only, never the URL, which may carry credentials.
   * @throws {Error} When `semconv` is set to anything other than `"legacy"` or
   *   `"genai"`. Both checks run before the flush timer starts.
   */
  constructor(options: OTLPExporterOptions) {
    assertHttpEndpoint(options.endpoint);
    const { headers, ...opts } = options;
    this.#headers = { ...headers };
    this.opts = opts;
    this.naming = resolveSpanNaming(opts.semconv, "OTLPExporter");
    const intervalMs = opts.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
    this.timer = setInterval(() => {
      void this.flush();
    }, intervalMs);
    // Don't keep the event loop alive just for the flush timer.
    this.timer.unref?.();
  }

  export(span: TuttiSpan): void {
    if (this.shuttingDown) return;
    if (span.status === "running") return;
    this.buffer.push(span);
    this.enforceBufferCap();
    const limit = this.opts.maxBatchSize ?? DEFAULT_BATCH_SIZE;
    if (this.buffer.length >= limit) {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    // Coalesce concurrent flush triggers so we never POST the same batch
    // twice when both the timer and a size-based trigger fire together.
    // Spans buffered while a send was in flight are sent by the next pass,
    // so a shutdown does not lose them.
    while (this.inFlight || this.buffer.length > 0) {
      if (this.inFlight) {
        await this.inFlight;
        continue;
      }
      const batch = this.buffer;
      this.buffer = [];
      this.inFlight = this.sendSafely(batch).finally(() => {
        this.inFlight = undefined;
      });
      await this.inFlight;
    }
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    await this.flush();
  }

  /** Drop the oldest spans beyond the cap, telling the owner how many. */
  private enforceBufferCap(): void {
    const cap = this.opts.maxBufferedSpans ?? DEFAULT_MAX_BUFFERED_SPANS;
    const excess = this.buffer.length - cap;
    if (excess <= 0) return;
    this.buffer.splice(0, excess);
    this.report(new Error(`OTLP export buffer full: dropped ${excess} oldest span(s)`), 0);
  }

  /** Call the owner's error sink without letting it throw into the export path. */
  private report(err: unknown, attempt: number): void {
    try {
      this.opts.onError?.(err, attempt);
    } catch {
      // A broken logger must not turn an exporter failure into an agent failure.
    }
  }

  /** Send a batch; any failure is reported, never thrown. */
  private async sendSafely(batch: TuttiSpan[]): Promise<void> {
    try {
      await this.send(batch);
    } catch (err) {
      this.report(err, MAX_RETRIES);
    }
  }

  private async send(batch: TuttiSpan[]): Promise<void> {
    const payloadBytes = JsonTraceSerializer.serializeRequest(
      batch.map((span) => tuttiSpanToReadableSpan(sanitiseSpan(span), this.naming)),
    );
    if (!payloadBytes) return; // serialiser produced nothing — drop silently
    // Decode to string: JsonTraceSerializer's output is UTF-8 JSON, and
    // passing a string body avoids @types/node's stricter undici BodyInit
    // typing (which rejects raw Uint8Array in some setups).
    const payload = new TextDecoder().decode(payloadBytes);

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        // Abort a hung collector so it cannot stall every later flush.
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
        let res: Response;
        try {
          res = await fetch(this.opts.endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...this.#headers,
            },
            body: payload,
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
        if (res.ok) return;
        // 4xx is permanent (bad payload, bad auth), except 408 and 429 which
        // mean "try again later". Drop and surface the permanent ones.
        if (res.status >= 400 && res.status < 500 && !RETRYABLE_CLIENT_STATUSES.has(res.status)) {
          this.report(
            new Error(`OTLP export rejected: ${res.status} ${res.statusText}`),
            attempt,
          );
          return;
        }
        throw new Error(`OTLP export failed: ${res.status} ${res.statusText}`);
      } catch (err) {
        this.report(err, attempt);
        if (attempt >= MAX_RETRIES) return;
        // Exponential backoff: 1s, 2s, 4s. Capped by attempt count = 3.
        const delayMs = 1000 * 2 ** (attempt - 1);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
}
