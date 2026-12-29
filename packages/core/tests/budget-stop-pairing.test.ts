import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ChatMessage, Voice } from "@tuttiai/types";

import { AgentRunner } from "../src/agent-runner.js";
import { EventBus } from "../src/event-bus.js";
import { InMemorySessionStore } from "../src/session-store.js";
import { createMockProvider, simpleAgent, toolUseResponse } from "./helpers/mock-provider.js";

function reader(): Voice {
  return {
    name: "reader",
    required_permissions: [],
    tools: [{ name: "read", description: "Read", parameters: z.object({ path: z.string() }), execute: vi.fn(async () => ({ content: "x" })) }],
  };
}

/** Ids of tool calls in the history that no later user message answers. */
function unanswered(messages: ChatMessage[]): string[] {
  const asked: string[] = [];
  const answered = new Set<string>();
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const b of m.content) {
      if (b.type === "tool_use") asked.push(b.id);
      if (b.type === "tool_result") answered.add(b.tool_use_id);
    }
  }
  return asked.filter((id) => !answered.has(id));
}

describe("AgentRunner token budget stop", () => {
  it("leaves no tool call unanswered in the saved session and makes no further model call", async () => {
    const provider = createMockProvider([toolUseResponse("read", { path: "a" }, "t1")]);
    const sessions = new InMemorySessionStore();
    const runner = new AgentRunner(provider, new EventBus(), sessions);
    const result = await runner.run({ ...simpleAgent, voices: [reader()], budget: { max_tokens: 5 } }, "go");
    const saved = sessions.get(result.session_id);
    expect(unanswered(saved?.messages ?? [])).toEqual([]);
    expect(provider.chat).toHaveBeenCalledTimes(1);
  });
});
