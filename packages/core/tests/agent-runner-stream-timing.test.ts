/**
 * The turn loop records time to first chunk and time to first token on the
 * `llm.completion` span of a streamed call, and leaves both out otherwise.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TuttiSpan } from "@tuttiai/telemetry";
import type { StreamChunk } from "@tuttiai/types";

import { AgentRunner } from "../src/agent-runner.js";
import { AuthenticationError, ProviderError } from "../src/errors.js";
import { EventBus } from "../src/event-bus.js";
import { InMemorySessionStore } from "../src/session-store.js";
import { getTuttiTracer } from "../src/telemetry.js";
import { createMockProvider, simpleAgent, textResponse } from "./helpers/mock-provider.js";

/** One provider attempt: chunks that arrive after a delay, then maybe an error. */
interface Attempt { steps: Array<[delayMs: number, chunk: StreamChunk]>; error?: Error }

const text = (t: string): StreamChunk => ({ type: "text", text: t });
const tool: StreamChunk = { type: "tool_use", tool: { id: "t1", name: "missing_tool", input: {} } };
const usage: StreamChunk = { type: "usage", usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn" };

/** A provider whose stream moves the fake clock before each chunk. */
function scriptedProvider(attempts: Attempt[]): ReturnType<typeof createMockProvider> {
  const provider = createMockProvider([textResponse("unused")]);
  let index = 0;
  provider.stream = vi.fn(async function* (): AsyncGenerator<StreamChunk> {
    const attempt = attempts[index++];
    if (attempt === undefined) throw new Error("No more scripted attempts");
    for (const [delay, chunk] of attempt.steps) {
      vi.advanceTimersByTime(delay);
      yield chunk;
    }
    if (attempt.error) throw attempt.error;
  });
  return provider;
}

/** Run the agent and return its closed llm.completion spans and the outcome. */
async function runAndCapture(
  provider: ReturnType<typeof createMockProvider>,
  streaming: boolean,
): Promise<{ spans: TuttiSpan[]; error?: unknown }> {
  const spans: TuttiSpan[] = [];
  const unsubscribe = getTuttiTracer().subscribe((s) => {
    if (s.status !== "running" && s.name === "llm.completion") spans.push(s);
  });
  const runner = new AgentRunner(provider, new EventBus(), new InMemorySessionStore());
  const run = runner.run({ ...simpleAgent, streaming }, "hi").then(() => undefined, (error: unknown) => error);
  await vi.advanceTimersByTimeAsync(10_000);
  const error = await run;
  unsubscribe();
  return { spans, error };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("AgentRunner stream timing: happy path", () => {
  it("puts both times on the llm.completion span of a streamed call", async () => {
    const provider = scriptedProvider([{ steps: [[40, usage], [80, text("Hello")], [30, text(" there")]] }]);
    const { spans, error } = await runAndCapture(provider, true);
    expect(error).toBeUndefined();
    expect(spans).toHaveLength(1);
    const attrs = spans[0]?.attributes;
    expect(attrs?.time_to_first_chunk_ms).toBe(40);
    expect(attrs?.time_to_first_token_ms).toBe(120);
  });

  it("keeps chunk time <= token time <= span duration", async () => {
    const provider = scriptedProvider([{ steps: [[25, text("a")], [500, usage]] }]);
    const { spans } = await runAndCapture(provider, true);
    const span = spans[0];
    const chunk = span?.attributes.time_to_first_chunk_ms ?? Number.NaN;
    const token = span?.attributes.time_to_first_token_ms ?? Number.NaN;
    expect(Number.isInteger(chunk) && chunk >= 0).toBe(true);
    expect(chunk).toBeLessThanOrEqual(token);
    expect(token).toBeLessThanOrEqual(span?.duration_ms ?? -1);
  });

  it("leaves both keys off the span of a call that does not stream", async () => {
    const { spans } = await runAndCapture(createMockProvider([textResponse("Hi")]), false);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.attributes).not.toHaveProperty("time_to_first_chunk_ms");
    expect(spans[0]?.attributes).not.toHaveProperty("time_to_first_token_ms");
  });
});

describe("AgentRunner stream timing: retries and errors", () => {
  it("keeps the times of the attempt that succeeded after a retry", async () => {
    const provider = scriptedProvider([
      { steps: [[50, text("partial")]], error: new ProviderError("unavailable", { provider: "test", status: 503 }) },
      { steps: [[300, usage], [100, text("Done")]] },
    ]);
    const { spans, error } = await runAndCapture(provider, true);
    expect(error).toBeUndefined();
    expect(provider.stream).toHaveBeenCalledTimes(2);
    expect(spans[0]?.attributes.time_to_first_chunk_ms).toBe(300);
    expect(spans[0]?.attributes.time_to_first_token_ms).toBe(400);
  });

  it("leaves both keys off a failed span whose stream failed before any chunk", async () => {
    const provider = scriptedProvider([{ steps: [], error: new AuthenticationError("test") }]);
    const { spans, error } = await runAndCapture(provider, true);
    expect(error).toBeInstanceOf(AuthenticationError);
    expect(spans[0]?.status).toBe("error");
    expect(spans[0]?.attributes).not.toHaveProperty("time_to_first_chunk_ms");
    expect(spans[0]?.attributes).not.toHaveProperty("time_to_first_token_ms");
  });

  it("keeps the chunk time on a failed span whose stream failed after a non-text chunk", async () => {
    const failure = new ProviderError("bad request", { provider: "test", status: 400 });
    const provider = scriptedProvider([{ steps: [[60, tool]], error: failure }]);
    const { spans, error } = await runAndCapture(provider, true);
    expect(error).toBe(failure);
    expect(spans[0]?.status).toBe("error");
    expect(spans[0]?.attributes.time_to_first_chunk_ms).toBe(60);
    expect(spans[0]?.attributes).not.toHaveProperty("time_to_first_token_ms");
  });
});
