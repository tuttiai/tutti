import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OTLPExporter } from "../src/exporters/index.js";
import { TuttiTracer } from "../src/tracer.js";
import type { TuttiSpan } from "../src/types.js";

const ENDPOINT = "http://collector.test/v1/traces";

function closedSpan(tracer: TuttiTracer, name = "tool.call"): TuttiSpan {
  const span = tracer.startSpan(name, "tool", { tool_name: "echo" });
  tracer.endSpan(span.span_id, "ok");
  return span;
}

/** Count the spans inside an OTLP/JSON request body. */
function spanCount(body: unknown): number {
  if (typeof body !== "string") throw new Error("expected a string body");
  const parsed = JSON.parse(body) as {
    resourceSpans: Array<{ scopeSpans: Array<{ spans: unknown[] }> }>;
  };
  return parsed.resourceSpans.flatMap((r) => r.scopeSpans).reduce((n, s) => n + s.spans.length, 0);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("TuttiTracer ring buffer", () => {
  it("keeps a running root span alive while closed child spans fill the buffer", () => {
    const tracer = new TuttiTracer({ max_spans: 3 });
    const root = tracer.startSpan("agent.run", "agent");
    for (let i = 0; i < 6; i++) {
      const child = tracer.startSpan(`tool.${i}`, "tool", {}, root.span_id);
      tracer.endSpan(child.span_id, "ok");
    }

    // The runtime closes the root span after its last tool call. An
    // eviction of the root would make this throw and fail the agent run.
    expect(() => tracer.endSpan(root.span_id, "ok")).not.toThrow();
    expect(tracer.getAllSpans().length).toBeLessThanOrEqual(3);
  });
});

describe("OTLPExporter delivery", () => {
  it("sends spans that were buffered while an earlier batch was in flight on shutdown", async () => {
    let release: (() => void) | undefined;
    const fetchMock = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(new Response("", { status: 200 }));
          }),
      )
      .mockImplementation(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const exporter = new OTLPExporter({ endpoint: ENDPOINT, maxBatchSize: 1 });
    const tracer = new TuttiTracer();

    exporter.export(closedSpan(tracer, "first"));
    exporter.export(closedSpan(tracer, "second"));
    const done = exporter.shutdown();
    release?.();
    await done;

    const sent = fetchMock.mock.calls.reduce((n, call) => n + spanCount(call[1].body), 0);
    expect(sent).toBe(2);
  });

  it.each([408, 429])("retries a %i response instead of dropping the batch", async (status) => {
    const fetchMock = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response("", { status }))
      .mockResolvedValue(new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const exporter = new OTLPExporter({ endpoint: ENDPOINT, maxBatchSize: 1000, onError: () => {} });

    exporter.export(closedSpan(new TuttiTracer()));
    const done = exporter.shutdown();
    await vi.advanceTimersByTimeAsync(2_000);
    await done;

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never rejects when the onError callback itself throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("connection refused"))));
    const exporter = new OTLPExporter({
      endpoint: ENDPOINT,
      maxBatchSize: 1000,
      onError: () => {
        throw new Error("logger is broken");
      },
    });

    exporter.export(closedSpan(new TuttiTracer()));
    const outcome = exporter.shutdown().then(
      () => "resolved",
      () => "rejected",
    );
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await outcome).toBe("resolved");
  });

  it("bounds the buffer while a send is stuck and reports the dropped spans", async () => {
    let release: (() => void) | undefined;
    const fetchMock = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            release = () => resolve(new Response("", { status: 200 }));
          }),
      )
      .mockImplementation(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const onError = vi.fn();
    const exporter = new OTLPExporter({
      endpoint: ENDPOINT,
      maxBatchSize: 1,
      maxBufferedSpans: 5,
      onError,
    });
    const tracer = new TuttiTracer();

    for (let i = 0; i < 21; i++) exporter.export(closedSpan(tracer, `s${i}`));
    const done = exporter.shutdown();
    release?.();
    await done;

    const secondBatch = fetchMock.mock.calls[1]?.[1].body;
    expect(spanCount(secondBatch)).toBe(5);
    expect(onError).toHaveBeenCalled();
  });

  it("aborts a send to a hung collector and reports it, so later flushes are not stalled", async () => {
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onError = vi.fn();
    const exporter = new OTLPExporter({
      endpoint: ENDPOINT,
      maxBatchSize: 1000,
      timeoutMs: 1_000,
      onError,
    });

    exporter.export(closedSpan(new TuttiTracer()));
    const done = exporter.shutdown().then(() => "settled");
    await vi.advanceTimersByTimeAsync(30_000);

    expect(await done).toBe("settled");
    expect(onError).toHaveBeenCalled();
  });
});
