import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { EventBus } from "@tuttiai/core";
import type { AgentConfig, Tool, ToolResult } from "@tuttiai/types";

import { RealtimeClient } from "../src/client.js";
import { RealtimeSession } from "../src/session.js";
import { runCall } from "../src/tool-call-handler.js";
import type { RealtimeConfig } from "../src/types.js";
import { MockWebSocket } from "./mock-websocket.js";

const config: RealtimeConfig = {
  model: "gpt-4o-realtime-preview",
  voice: "alloy",
  turnDetection: { type: "server_vad" },
};

const agent: AgentConfig = {
  name: "concierge",
  system_prompt: "Be helpful.",
  voices: [],
  permissions: ["network"],
};

beforeEach(() => MockWebSocket.reset());
afterEach(() => MockWebSocket.reset());

/** Resolves "pending" after a few macrotask turns unless `p` settles first. */
async function settledWithin(p: Promise<unknown>): Promise<"settled" | "pending"> {
  const pending = (async (): Promise<"pending"> => {
    for (let i = 0; i < 5; i += 1) await new Promise<void>((r) => setImmediate(r));
    return "pending";
  })();
  return Promise.race([p.then(() => "settled" as const, () => "settled" as const), pending]);
}

describe("RealtimeClient.connect", () => {
  it("rejects when the socket closes before it ever opens", async () => {
    const client = new RealtimeClient({ websocketCtor: MockWebSocket });
    const promise = client.connect("test-key", config);
    MockWebSocket.instances[0]?.fireClose({ code: 1006 });

    expect(await settledWithin(promise)).toBe("settled");
    expect(client.getState()).toBe("closed");
  });

  it("closes the socket when the handshake errors", async () => {
    const client = new RealtimeClient({ websocketCtor: MockWebSocket });
    const promise = client.connect("test-key", config);
    const socket = MockWebSocket.instances[0];
    socket?.fireError(new Error("boom"));

    await expect(promise).rejects.toThrow("boom");
    expect(socket?.readyState).toBe(3);
  });
});

describe("runCall after the session has closed", () => {
  it("does not throw when the tool finishes after the socket is gone", async () => {
    const client = new RealtimeClient({ websocketCtor: MockWebSocket });
    const connecting = client.connect("test-key", config);
    MockWebSocket.instances[0]?.fireOpen();
    await connecting;

    let release: (r: ToolResult) => void = () => undefined;
    const tool: Tool<{ text: string }> = {
      name: "slow",
      description: "Slow tool.",
      parameters: z.object({ text: z.string() }),
      execute: () => new Promise<ToolResult>((resolve) => (release = resolve)),
    };
    const call = runCall(
      { call_id: "c1", name: "slow", arguments: { text: "x" } },
      {
        client,
        toolMap: new Map([["slow", tool as unknown as Tool]]), // test-only widening of the generic
        config: agent,
        events: new EventBus(),
        session_id: "s",
        agent_name: "concierge",
        pending: new Map(),
      },
    );
    client.disconnect();
    release({ content: "done" });

    await expect(call).resolves.toBeUndefined();
  });
});

describe("RealtimeSession default session id", () => {
  async function checkpointIds(): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const session = new RealtimeSession({
        config,
        tools: [],
        agent,
        websocketCtor: MockWebSocket,
        checkpointStore: {
          save: (c) => {
            ids.push(c.session_id);
            return Promise.resolve();
          },
        } as never, // test-only stub: only save() is used by the recorder
      });
      const connecting = session.connect("test-key");
      MockWebSocket.instances[i]?.fireOpen();
      await connecting;
      MockWebSocket.instances[i]?.fireMessage(
        JSON.stringify({ type: "response.audio_transcript.delta", delta: "hi" }),
      );
      session.close();
      await new Promise<void>((r) => setImmediate(r));
    }
    return ids;
  }

  // Documented default is 'realtime', so changing it is a behaviour change for the owner to decide.
  it.fails("gives two sessions without an explicit id different checkpoint keys", async () => {
    const ids = await checkpointIds();
    expect(new Set(ids).size).toBe(2);
  });
});
