import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentConfig } from "@tuttiai/types";

import { createMockProvider, textResponse } from "../helpers/mock-provider.js";
import { countEvents, freezeHost, heldProvider } from "./host-pause.js";
import { bootAgent, countingVoice, memoryStores, toolCalls, workerAgent, type Counts, type Stores } from "./restart-fixture.js";

beforeEach(() => {
  freezeHost();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a durable run that has completed", () => {
  it("leaves no checkpoint, so the next run on the session takes its new input", async () => {
    const stores = memoryStores();
    const c: Counts = { safe_tool: 0, danger_tool: 0, slow_tool: 0 };
    const durable = workerAgent(countingVoice(c), { durable: true });
    const first = bootAgent(stores, createMockProvider([toolCalls("safe_tool"), textResponse("done")]), durable);
    const { session_id } = await first.run("worker", "go");
    expect(await stores.checkpoints.loadLatest(session_id)).toBeNull();

    const secondProvider = createMockProvider([textResponse("second answer")]);
    const second = bootAgent(stores, secondProvider, durable);
    const events = countEvents(second, ["checkpoint:restored", "agent:end"]);
    const result = await second.run("worker", "new question", session_id);

    expect(events.get("checkpoint:restored")).toBe(0);
    expect(result.output).toBe("second answer");
    expect(JSON.stringify(result.messages)).toContain("new question");
    expect(JSON.stringify(secondProvider.chat.mock.calls[0])).toContain("new question");
    expect(c.safe_tool).toBe(1);
  });
});

/**
 * Run the session again on a fresh runtime and check that it resumes the kept
 * checkpoint: one restore, the tool result reaches the model, the tool does
 * not run again.
 */
async function expectResumed(stores: Stores, durable: AgentConfig, session_id: string, c: Counts): Promise<void> {
  expect(await stores.checkpoints.loadLatest(session_id)).not.toBeNull();
  const provider = createMockProvider([textResponse("resumed answer")]);
  const next = bootAgent(stores, provider, durable);
  const events = countEvents(next, ["checkpoint:restored"]);
  const result = await next.run("worker", "go", session_id);

  expect(events.get("checkpoint:restored")).toBe(1);
  expect(result.output).toBe("resumed answer");
  expect(JSON.stringify(provider.chat.mock.calls[0])).toContain("safe_tool ok");
  expect(c.safe_tool).toBe(1);
}

describe("a durable run that has not completed", () => {
  it("keeps its checkpoint when the model call fails, so the session can resume it", async () => {
    const stores = memoryStores();
    const c: Counts = { safe_tool: 0, danger_tool: 0, slow_tool: 0 };
    const durable = workerAgent(countingVoice(c), { durable: true });
    // The second call finds no response and throws a plain Error, which is not
    // a ProviderError, so it is not retried and no backoff timer runs.
    const first = bootAgent(stores, createMockProvider([toolCalls("safe_tool")]), durable);
    let session_id = "";
    first.events.on("agent:start", (e) => (session_id = e.session_id));

    await expect(first.run("worker", "go")).rejects.toThrow("No more mock responses");
    await expectResumed(stores, durable, session_id, c);
  });

  it("keeps its checkpoint when its caller aborts it, so the session can resume it", async () => {
    const stores = memoryStores();
    const c: Counts = { safe_tool: 0, danger_tool: 0, slow_tool: 0 };
    const durable = workerAgent(countingVoice(c), { durable: true });
    const { provider, held } = heldProvider([toolCalls("safe_tool"), textResponse("never sent")], 1);
    const first = bootAgent(stores, provider, durable);
    const controller = new AbortController();
    let session_id = "";
    first.events.on("agent:start", (e) => (session_id = e.session_id));
    const run = first.run("worker", "go", undefined, { signal: controller.signal });

    await held;
    controller.abort("client went away");
    await expect(run).rejects.toThrow();
    await expectResumed(stores, durable, session_id, c);
  });
});
