/**
 * Two voices that expose the same tool name: the runtime takes the first match
 * and sends the call there. That routing is unchanged; it now logs one warning
 * per colliding name, naming the tool and both voices.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { z } from "zod";
import type { Tool, Voice } from "@tuttiai/types";

import { AgentRunner } from "../src/agent-runner.js";
import { EventBus } from "../src/event-bus.js";
import { InMemorySessionStore } from "../src/session-store.js";
import { logger } from "../src/logger.js";
import { warnOnToolCollisions } from "../src/tool-collisions.js";
import { createMockProvider, textResponse, toolUseResponse, simpleAgent } from "./helpers/mock-provider.js";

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

afterEach(() => {
  vi.restoreAllMocks();
});

function toolOf(voice: Voice): Tool {
  const tool = voice.tools[0];
  if (!tool) throw new Error("voice has no tool");
  return tool;
}

describe("warnOnToolCollisions", () => {
  it("warns once per colliding name, naming the tool and both voices", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const voices = [voiceWith("mcp-a", "search", "read"), voiceWith("mcp-b", "write", "search"), voiceWith("mcp-c", "search")];

    warnOnToolCollisions("assistant", voices);

    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toMatchObject({ tool: "search", first_voice: "mcp-a", shadowed_voice: "mcp-b" });
    expect(String(warn.mock.calls[0]?.[1])).toContain('calls go to "mcp-a"');
  });

  it("is silent for distinct tool names and for the same voice listed twice", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const shared = voiceWith("mcp-a", "search");

    warnOnToolCollisions("assistant", [shared, shared, voiceWith("mcp-b", "write")]);

    expect(warn).not.toHaveBeenCalled();
  });
});

describe("AgentRunner tool collisions", () => {
  it("still runs, warns, and routes the call to the first voice", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const provider = createMockProvider([toolUseResponse("search", {}), textResponse("done")]);
    const runner = new AgentRunner(provider, new EventBus(), new InMemorySessionStore());
    const first = voiceWith("mcp-a", "search");
    const second = voiceWith("mcp-b", "search");
    const secondExecute = vi.spyOn(toolOf(second), "execute");
    const firstExecute = vi.spyOn(toolOf(first), "execute");

    const result = await runner.run({ ...simpleAgent, voices: [first, second] }, "hi");

    expect(result.output).toBe("done");
    expect(firstExecute).toHaveBeenCalledOnce();
    expect(secondExecute).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
  });
});
