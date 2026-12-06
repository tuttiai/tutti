/**
 * Two voices that expose the same tool name: the runtime used to take the
 * first match and send the call there without any sign. It now refuses the
 * run, naming the tool and both voices.
 */

import { describe, it, expect } from "vitest";
import { z } from "zod";
import type { Voice } from "@tuttiai/types";

import { AgentRunner } from "../src/agent-runner.js";
import { EventBus } from "../src/event-bus.js";
import { InMemorySessionStore } from "../src/session-store.js";
import { ScoreValidationError } from "../src/errors.js";
import { assertNoToolCollisions } from "../src/tool-collisions.js";
import { createMockProvider, textResponse, simpleAgent } from "./helpers/mock-provider.js";

function voiceWith(name: string, ...tools: string[]): Voice {
  return {
    name,
    required_permissions: [],
    tools: tools.map((tool) => ({
      name: tool,
      description: tool,
      parameters: z.object({}),
      execute: () => Promise.resolve({ content: name }),
    })),
  };
}

describe("assertNoToolCollisions", () => {
  it("names the tool and both voices", () => {
    const voices = [voiceWith("mcp-a", "search", "read"), voiceWith("mcp-b", "write", "search")];

    expect(() => assertNoToolCollisions("assistant", voices)).toThrow(ScoreValidationError);
    expect(() => assertNoToolCollisions("assistant", voices)).toThrow(/"search".*"mcp-a".*"mcp-b"/s);
  });

  it("accepts voices with distinct tool names and the same voice listed twice", () => {
    const shared = voiceWith("mcp-a", "search");

    expect(() => assertNoToolCollisions("assistant", [shared, shared, voiceWith("mcp-b", "write")])).not.toThrow();
  });
});

describe("AgentRunner tool collisions", () => {
  it("rejects the run before any model call", async () => {
    const provider = createMockProvider([textResponse("never reached")]);
    const runner = new AgentRunner(provider, new EventBus(), new InMemorySessionStore());
    const agent = { ...simpleAgent, voices: [voiceWith("mcp-a", "search"), voiceWith("mcp-b", "search")] };

    await expect(runner.run(agent, "hi")).rejects.toThrow(/both provide a tool named "search"/);
    expect(provider.chat).not.toHaveBeenCalled();
  });
});
