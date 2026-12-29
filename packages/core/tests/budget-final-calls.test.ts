import { describe, it, expect, vi } from "vitest";
import { z } from "zod";
import type { AgentConfig, ChatResponse, Voice } from "@tuttiai/types";
import { AgentRunner } from "../src/agent-runner.js";
import { EventBus } from "../src/event-bus.js";
import { InMemorySessionStore } from "../src/session-store.js";
import { createMockProvider, simpleAgent } from "./helpers/mock-provider.js";

const MODEL = "claude-sonnet-4-20250514"; // $3 / $15 per 1M tokens

/** A response with a fixed usage: 1000 in, 100 out, i.e. $0.0045. */
function reply(content: ChatResponse["content"], stop: ChatResponse["stop_reason"]): ChatResponse {
  return { id: "r", content, stop_reason: stop, usage: { input_tokens: 1000, output_tokens: 100 } };
}

const reader: Voice = {
  name: "reader",
  required_permissions: [],
  tools: [{ name: "read", description: "Read", parameters: z.object({}), execute: async () => ({ content: "x" }) }],
};

/** Runs the agent with a recording cost store and returns the cost it was asked to store. */
async function recordedCost(provider: ReturnType<typeof createMockProvider>, agent: AgentConfig): Promise<number> {
  const record = vi.fn(async (_entry: { cost_usd: number }) => undefined);
  const store = { record, sumSince: vi.fn(async () => 0) };
  const runner = new AgentRunner(provider, new EventBus(), new InMemorySessionStore(), undefined, undefined, undefined, undefined, undefined, store);
  const result = await runner.run(agent, "go");
  expect(result.usage.input_tokens).toBe(provider.chat.mock.calls.length * 1000);
  return record.mock.calls.at(0)?.[0].cost_usd ?? -1;
}

describe("the run budget counts every provider call", () => {
  it("counts the final-answer call", async () => {
    const provider = createMockProvider([
      reply([{ type: "tool_use", id: "t1", name: "read", input: {} }], "tool_use"),
      reply([{ type: "text", text: "answer" }], "end_turn"),
    ]);
    const cost = await recordedCost(provider, { ...simpleAgent, model: MODEL, voices: [reader], max_turns: 1, budget: { max_cost_usd: 1 } });
    expect(cost).toBeCloseTo(2 * 0.0045, 6);
  });

  it("counts a structured-output retry call", async () => {
    const provider = createMockProvider([
      reply([{ type: "text", text: "not json" }], "end_turn"),
      reply([{ type: "text", text: '{"a":1}' }], "end_turn"),
    ]);
    const cost = await recordedCost(provider, { ...simpleAgent, model: MODEL, outputSchema: z.object({ a: z.number() }), budget: { max_cost_usd: 1 } });
    expect(cost).toBeCloseTo(2 * 0.0045, 6);
  });
});
