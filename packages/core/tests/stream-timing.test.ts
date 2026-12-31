import { describe, expect, it, vi } from "vitest";
import type { StreamChunk } from "@tuttiai/types";

import { timeStream, type StreamTiming } from "../src/providers/stream-timing.js";

/** A step is a chunk that arrives `at` ms after the request, or an error. */
type Step = { at: number; chunk: StreamChunk } | { at: number; error: Error };

const text = (at: number, t: string): Step => ({ at, chunk: { type: "text", text: t } });
const tool = (at: number): Step => ({ at, chunk: { type: "tool_use", tool: { id: "t1", name: "x", input: {} } } });
const usage = (at: number): Step => ({
  at, chunk: { type: "usage", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn" },
});

/** A fake source on a fake clock that starts at 1000 ms. */
function scripted(steps: Step[]): { source: AsyncIterable<StreamChunk>; now: () => number } {
  let clock = 1000;
  async function* source(): AsyncGenerator<StreamChunk> {
    for (const step of steps) {
      clock = 1000 + step.at;
      if ("error" in step) throw step.error;
      yield step.chunk;
    }
  }
  return { source: source(), now: () => clock };
}

/** Drain the timed stream; return the merged timing, the chunks and any error. */
async function drain(steps: Step[]): Promise<{ timing: StreamTiming; chunks: StreamChunk[]; error?: unknown }> {
  const { source, now } = scripted(steps);
  const timing: StreamTiming = {};
  const chunks: StreamChunk[] = [];
  try {
    for await (const c of timeStream(source, (t) => Object.assign(timing, t), now)) chunks.push(c);
  } catch (error) {
    return { timing, chunks, error };
  }
  return { timing, chunks };
}

describe("timeStream: happy path", () => {
  it("reports the first chunk and the first token from the start of the request", async () => {
    const { timing, chunks } = await drain([tool(120), text(340, "Hi"), text(400, "!"), usage(500)]);
    expect(timing).toEqual({ time_to_first_chunk_ms: 120, time_to_first_token_ms: 340 });
    expect(chunks).toHaveLength(4);
  });

  it("reports the same time for both when the first chunk is text", async () => {
    const { timing } = await drain([text(75, "Hello"), usage(90)]);
    expect(timing).toEqual({ time_to_first_chunk_ms: 75, time_to_first_token_ms: 75 });
  });

  it("reports each field once, in order, chunk first", async () => {
    const { source, now } = scripted([usage(10), text(20, "a"), text(30, "b")]);
    const sink = vi.fn();
    for await (const c of timeStream(source, sink, now)) expect(c).toBeDefined();
    expect(sink.mock.calls).toEqual([[{ time_to_first_chunk_ms: 10 }], [{ time_to_first_token_ms: 20 }]]);
  });

  it("yields exactly what the source yields", async () => {
    const steps = [text(1, "a"), tool(2), usage(3)];
    const { chunks } = await drain(steps);
    expect(chunks).toEqual(steps.map((s) => ("chunk" in s ? s.chunk : undefined)));
  });
});

describe("timeStream: edge cases", () => {
  it("leaves the token time unset for a stream of tool calls only", async () => {
    const { timing } = await drain([tool(200), usage(210)]);
    expect(timing).toEqual({ time_to_first_chunk_ms: 200 });
  });

  it("does not count an empty text chunk as a token", async () => {
    const { timing } = await drain([text(50, ""), text(80, "x")]);
    expect(timing).toEqual({ time_to_first_chunk_ms: 50, time_to_first_token_ms: 80 });
  });

  it("reports only the chunk time for a usage-only stream", async () => {
    const { timing } = await drain([usage(30)]);
    expect(timing).toEqual({ time_to_first_chunk_ms: 30 });
  });

  it("reports nothing for an empty stream", async () => {
    const { timing, chunks } = await drain([]);
    expect(timing).toEqual({});
    expect(chunks).toEqual([]);
  });

  it("rounds to whole milliseconds and never reports below zero", async () => {
    let calls = 0;
    const now = (): number => (calls++ === 0 ? 100 : 99.4);
    const { source } = scripted([text(0, "a")]);
    const timing: StreamTiming = {};
    for await (const c of timeStream(source, (t) => Object.assign(timing, t), now)) expect(c).toBeDefined();
    expect(timing).toEqual({ time_to_first_chunk_ms: 0, time_to_first_token_ms: 0 });
  });

  it("keeps the chunk time no later than the token time", async () => {
    const { timing } = await drain([usage(12.6), tool(13.2), text(13.4, "a")]);
    expect(timing.time_to_first_chunk_ms).toBeLessThanOrEqual(timing.time_to_first_token_ms ?? -1);
  });

  it("starts a fresh clock for each iteration", async () => {
    let clock = 0;
    const source: AsyncIterable<StreamChunk> = {
      async *[Symbol.asyncIterator]() { clock += 40; yield { type: "text", text: "a" }; },
    };
    const sink = vi.fn();
    const timed = timeStream(source, sink, () => clock);
    for await (const c of timed) expect(c).toBeDefined();
    clock = 1000;
    for await (const c of timed) expect(c).toBeDefined();
    expect(sink.mock.calls.map(([t]) => t)).toEqual([
      { time_to_first_chunk_ms: 40, time_to_first_token_ms: 40 },
      { time_to_first_chunk_ms: 40, time_to_first_token_ms: 40 },
    ]);
  });
});

describe("timeStream: errors and early stops", () => {
  const boom = new Error("stream failed");

  it("reports nothing and rethrows when the stream fails before any chunk", async () => {
    const { timing, error } = await drain([{ at: 5, error: boom }]);
    expect(error).toBe(boom);
    expect(timing).toEqual({});
  });

  it("keeps both times when the stream fails after text", async () => {
    const { timing, error } = await drain([text(10, "a"), { at: 20, error: boom }]);
    expect(error).toBe(boom);
    expect(timing).toEqual({ time_to_first_chunk_ms: 10, time_to_first_token_ms: 10 });
  });

  it("keeps only the chunk time when the stream fails after a non-text chunk", async () => {
    const { timing, error } = await drain([tool(15), { at: 20, error: boom }]);
    expect(error).toBe(boom);
    expect(timing).toEqual({ time_to_first_chunk_ms: 15 });
  });

  it("passes an early break through to the source's return()", async () => {
    const cleanup = vi.fn();
    async function* source(): AsyncGenerator<StreamChunk> {
      try {
        yield { type: "tool_use", tool: { id: "t", name: "x", input: {} } };
        yield { type: "text", text: "never read" };
      } finally {
        cleanup();
      }
    }
    const timing: StreamTiming = {};
    for await (const c of timeStream(source(), (t) => Object.assign(timing, t), () => 0)) {
      expect(c.type).toBe("tool_use");
      break;
    }
    expect(cleanup).toHaveBeenCalledOnce();
    expect(timing).toEqual({ time_to_first_chunk_ms: 0 });
  });

  it("passes throw() through to the source", async () => {
    const throwSpy = vi.fn(async (err?: unknown): Promise<IteratorResult<StreamChunk>> => {
      throw err;
    });
    const source: AsyncIterable<StreamChunk> = {
      [Symbol.asyncIterator]: () => ({
        next: async (): Promise<IteratorResult<StreamChunk>> => ({ done: true, value: undefined }),
        throw: throwSpy,
      }),
    };
    const it = timeStream(source, vi.fn())[Symbol.asyncIterator]();
    await expect(it.throw?.(boom)).rejects.toBe(boom);
    expect(throwSpy).toHaveBeenCalledWith(boom);
  });

  it("ends cleanly on return() or rethrows on throw() when the source has neither", async () => {
    const source: AsyncIterable<StreamChunk> = {
      [Symbol.asyncIterator]: () => ({
        next: async (): Promise<IteratorResult<StreamChunk>> => ({ done: true, value: undefined }),
      }),
    };
    const it = timeStream(source, vi.fn())[Symbol.asyncIterator]();
    await expect(it.return?.()).resolves.toEqual({ done: true, value: undefined });
    await expect(it.throw?.(boom)).rejects.toBe(boom);
  });
});
