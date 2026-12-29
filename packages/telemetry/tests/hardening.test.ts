import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import type { WriteStream } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  InMemoryRunCostStore,
  OTLPExporter,
  JsonFileExporter,
  TuttiTracer,
  configureExporter,
  estimateCost,
  getRunCost,
  type SpanExporter,
  type TuttiSpan,
} from "../src/index.js";

const ANTHROPIC_KEY = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
const BEARER = "Bearer abcdefghijklmnopqrstuvwxyz0123456789";
const GITHUB = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
const ENDPOINT = "http://collector.test/v1/traces";

function leakySpan(): TuttiSpan {
  const tracer = new TuttiTracer();
  const span = tracer.startSpan("tool.call", "tool", {
    tool_name: "http_get",
    tool_input: {
      url: "https://user:hunter2@api.example.com/x",
      headers: { Authorization: BEARER, "x-api-key": "plain-key-value", Accept: "json" },
      nested: { password: "p4ssw0rd", note: `uses ${GITHUB} here` },
      max_tokens: 100,
    },
    router_fallback_error: `provider said invalid key ${ANTHROPIC_KEY}`,
  });
  tracer.endSpan(span.span_id, "error", { tool_output: `Authorization: ${BEARER}` }, {
    message: `401 for ${ANTHROPIC_KEY}`,
    stack: `Error: 401\n    at call (https://admin:s3cret@host/x)\n${GITHUB}`,
  });
  return span;
}

const SECRETS = [ANTHROPIC_KEY, BEARER, GITHUB, "hunter2", "plain-key-value", "p4ssw0rd", "s3cret"];

function expectNoSecrets(text: string): void {
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

describe("span export redaction", () => {
  let dir: string;
  beforeEach(() => {
    vi.useFakeTimers();
    dir = mkdtempSync(join(tmpdir(), "tutti-hardening-"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps credentials out of the OTLP request body", async () => {
    const bodies: string[] = [];
    vi.stubGlobal("fetch", (_url: string, init: { body: string }) => {
      bodies.push(init.body);
      return Promise.resolve(new Response("", { status: 200 }));
    });
    const exporter = new OTLPExporter({ endpoint: ENDPOINT });
    exporter.export(leakySpan());
    await exporter.shutdown();

    expect(bodies).toHaveLength(1);
    expectNoSecrets(bodies[0] ?? "");
    expect(bodies[0]).toContain("[REDACTED]");
    expect(bodies[0]).toContain("max_tokens");
  });

  it("keeps credentials out of the JSON file", async () => {
    const path = join(dir, "spans.jsonl");
    const exporter = new JsonFileExporter({ path });
    exporter.export(leakySpan());
    await exporter.shutdown();

    const text = readFileSync(path, "utf8");
    expectNoSecrets(text);
    expect(text).toContain("[REDACTED]");
  });

  it("does not alter the span the tracer holds", () => {
    const span = leakySpan();
    expect(JSON.stringify(span.attributes)).toContain("hunter2");
  });

  it("caps long attribute values, error messages and stacks on the way out", async () => {
    const bodies: string[] = [];
    vi.stubGlobal("fetch", (_url: string, init: { body: string }) => {
      bodies.push(init.body);
      return Promise.resolve(new Response("", { status: 200 }));
    });
    const tracer = new TuttiTracer();
    const span = tracer.startSpan("tool.call", "tool", { tool_input: "a".repeat(1_000_000) });
    tracer.endSpan(span.span_id, "error", { tool_output: { rows: "b".repeat(1_000_000) } }, {
      message: "m".repeat(100_000),
      stack: "s".repeat(100_000),
    });
    const exporter = new OTLPExporter({ endpoint: ENDPOINT });
    exporter.export(span);
    await exporter.shutdown();

    expect(bodies[0]?.length).toBeLessThan(30_000);
    expect(bodies[0]).toContain("[truncated");
  });
});

describe("OTLPExporter endpoint and headers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["file:///etc/passwd", "data:text/plain,x", "javascript:alert(1)", "ftp://host/x"])(
    "rejects the %s scheme",
    (endpoint) => {
      expect(() => new OTLPExporter({ endpoint })).toThrow(/not allowed/);
    },
  );

  it("rejects text that is not a URL without echoing it", () => {
    expect(() => new OTLPExporter({ endpoint: "user:pw@nowhere" })).toThrow(/not allowed|not a valid/);
    try {
      new OTLPExporter({ endpoint: "nonsense-secret-token" });
    } catch (err) {
      expect(String(err)).not.toContain("nonsense-secret-token");
    }
  });

  it("sends the headers but never shows them when the exporter is logged", async () => {
    vi.useFakeTimers();
    const seen: Array<Record<string, string>> = [];
    vi.stubGlobal("fetch", (_url: string, init: { headers: Record<string, string> }) => {
      seen.push(init.headers);
      return Promise.resolve(new Response("", { status: 200 }));
    });
    const exporter = new OTLPExporter({ endpoint: ENDPOINT, headers: { "x-honeycomb-team": "tok-123456" } });
    expect(JSON.stringify(exporter)).not.toContain("tok-123456");
    expect(inspect(exporter, { depth: 5 })).not.toContain("tok-123456");

    exporter.export(leakySpan());
    await exporter.shutdown();
    vi.useRealTimers();
    expect(seen[0]?.["x-honeycomb-team"]).toBe("tok-123456");
  });
});

describe("JsonFileExporter failure handling", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tutti-hardening-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("does not let a throwing onError escape from a stream error", () => {
    const exporter = new JsonFileExporter({
      path: join(dir, "a.jsonl"),
      onError: () => {
        throw new Error("logger is broken");
      },
    });
    exporter.export(leakySpan());
    // The stream is private; reaching it lets the test raise the same event a failing disk would.
    const stream = (exporter as unknown as { stream: WriteStream }).stream;
    expect(() => stream.emit("error", new Error("disk full"))).not.toThrow();
  });

  it("drops spans and reports once while the write buffer is over its cap", async () => {
    const path = join(dir, "b.jsonl");
    const onError = vi.fn();
    const exporter = new JsonFileExporter({ path, maxPendingBytes: 100, onError });
    for (let i = 0; i < 10; i++) exporter.export(leakySpan());
    await exporter.shutdown();

    const lines = readFileSync(path, "utf8").trim().split("\n");
    expect(lines.length).toBeLessThan(10);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe("TuttiTracer error paths", () => {
  it("ignores a second endSpan so exporters see the span closed once", () => {
    const tracer = new TuttiTracer();
    const closed = vi.fn();
    tracer.subscribe((s) => {
      if (s.status !== "running") closed(s.status);
    });
    const span = tracer.startSpan("agent.run", "agent");
    tracer.endSpan(span.span_id, "error", undefined, { message: "boom" });
    tracer.endSpan(span.span_id, "ok");

    expect(closed).toHaveBeenCalledTimes(1);
    expect(span.status).toBe("error");
  });

  it("contains a rejecting async subscriber", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const tracer = new TuttiTracer();
      tracer.subscribe(() => Promise.reject(new Error("listener failed")) as unknown as void);
      tracer.startSpan("agent.run", "agent");
      await new Promise((r) => setImmediate(r));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("contains a rejecting shutdown of a replaced exporter", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const bad: SpanExporter = {
        export: () => undefined,
        flush: () => Promise.resolve(),
        shutdown: () => Promise.reject(new Error("shutdown failed")),
      };
      configureExporter(bad);
      configureExporter(undefined);
      await new Promise((r) => setImmediate(r));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });
});

describe("cost", () => {
  it.each([
    [Number.NaN, 10],
    [10, Number.NaN],
    [Number.POSITIVE_INFINITY, 10],
    [-5, 10],
    [10, -1],
  ])("returns null, not a number, for usage %s / %s", (prompt, completion) => {
    expect(estimateCost("gpt-4o", prompt, completion)).toBeNull();
  });

  it("ignores unusable cache counts instead of returning NaN", () => {
    const cost = estimateCost("claude-sonnet-4", 1000, 100, { read: Number.NaN, written: -3 });
    expect(cost).toBe(estimateCost("claude-sonnet-4", 1000, 100));
    expect(Number.isFinite(cost)).toBe(true);
  });

  it("prices unknown models as null", () => {
    expect(estimateCost("no-such-model", 100, 100)).toBeNull();
  });

  it("sums a run without float noise and without NaN from bad usage fields", () => {
    const tracer = new TuttiTracer();
    const root = tracer.startSpan("agent.run", "agent");
    const usages = [
      { cost_usd: 0.1, prompt_tokens: 1 },
      { cost_usd: 0.2, prompt_tokens: Number.NaN, completion_tokens: Number.POSITIVE_INFINITY },
      { cost_usd: Number.NaN, total_tokens: -4 },
    ];
    for (const usage of usages) {
      const s = tracer.startSpan("llm.completion", "llm", usage, root.span_id);
      tracer.endSpan(s.span_id, "ok");
    }
    const cost = getRunCost(root.trace_id, tracer);
    expect(cost.cost_usd).toBe(0.3);
    expect(cost.prompt_tokens).toBe(1);
    expect(cost.completion_tokens).toBe(0);
    expect(cost.total_tokens).toBe(0);
  });
});

describe("InMemoryRunCostStore", () => {
  const rec = (id: string, cost: number, agent = "a") => ({
    run_id: id,
    agent_name: agent,
    started_at: new Date("2026-12-01T10:00:00Z"),
    cost_usd: cost,
    total_tokens: 10,
  });

  it("keeps at most max_records, dropping the oldest", async () => {
    const store = new InMemoryRunCostStore({ max_records: 3 });
    for (let i = 0; i < 10; i++) await store.record(rec(`r${i}`, 1));
    const ids = (await store.list({ order: "asc" })).map((r) => r.run_id);
    expect(ids).toHaveLength(3);
    expect(ids).toContain("r9");
  });

  it("rejects a non-positive max_records", () => {
    expect(() => new InMemoryRunCostStore({ max_records: 0 })).toThrow(/max_records/);
  });

  it("refuses a NaN cost so later totals stay numbers", async () => {
    const store = new InMemoryRunCostStore();
    await expect(store.record(rec("bad", Number.NaN))).rejects.toThrow(/finite/);
    await expect(store.record(rec("neg", -1))).rejects.toThrow(/not negative/);
    await store.record(rec("ok", 2));
    expect(await store.sumSince(new Date(0))).toBe(2);
  });

  it("keeps concurrent runs of different agents separate", async () => {
    const store = new InMemoryRunCostStore();
    await Promise.all(
      Array.from({ length: 50 }, (_, i) => store.record(rec(`r${i}`, 1, i % 2 ? "odd" : "even"))),
    );
    expect(await store.sumSince(new Date(0))).toBe(50);
    expect(await store.list({ agent_name: "odd" })).toHaveLength(25);
  });
});
