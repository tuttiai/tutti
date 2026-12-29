import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockProvider, textResponse } from "../helpers/mock-provider.js";
import { countEvents, freezeHost } from "./host-pause.js";
import { bootAgent, countingVoice, memoryStores, toolCalls, workerAgent, type Counts } from "./restart-fixture.js";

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
