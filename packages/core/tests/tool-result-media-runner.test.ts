/**
 * Tool results with media through the agent runner: the model gets the media,
 * events and logs get a summary, and bad media is dropped with a note.
 */

import { describe, it, expect } from "vitest";
import { z } from "zod";
import type { AgentConfig, ToolResult, TuttiEvent, Voice } from "@tuttiai/types";

import { AgentRunner } from "../src/agent-runner.js";
import { EventBus } from "../src/event-bus.js";
import { InMemorySessionStore } from "../src/session-store.js";
import { textResponse, toolUseResponse, simpleAgent } from "./helpers/mock-provider.js";
import { createCaptureProvider } from "./helpers/capture-provider.js";
import { MAX_MEDIA_PER_RESULT } from "../src/runner/result-media.js";
import { PNG } from "./helpers/media-fixtures.js";

function agentReturning(result: ToolResult): AgentConfig {
  const voice: Voice = {
    name: "browser",
    required_permissions: [],
    tools: [{ name: "shot", description: "Screenshot", parameters: z.object({}), execute: () => Promise.resolve(result) }],
  };
  return { ...simpleAgent, voices: [voice] };
}

async function runOnce(result: ToolResult): Promise<{ sent: string[]; events: TuttiEvent[]; messages: unknown }> {
  const events = new EventBus();
  const seen: TuttiEvent[] = [];
  events.onAny((e) => seen.push(e));
  const { provider, sent } = createCaptureProvider([toolUseResponse("shot", {}), textResponse("done")]);
  const out = await new AgentRunner(provider, events, new InMemorySessionStore()).run(agentReturning(result), "go");
  return { sent, events: seen, messages: out.messages };
}

describe("AgentRunner tool result media", () => {
  it("carries media to the next request beside the wrapped text", async () => {
    const { sent } = await runOnce({ content: "Shot.", media: [PNG] });
    const second = JSON.parse(sent[1] ?? "{}") as { messages: { content: unknown }[] };
    const block = (second.messages.at(-1)?.content as { content: string; media: unknown[] }[])[0];
    expect(block?.content).toContain("[TOOL RESULT: shot]");
    expect(block?.media).toEqual([PNG]);
  });

  it("never puts base64 in an event", async () => {
    const { events } = await runOnce({ content: "Shot.", media: [PNG] });
    const end = events.find((e) => e.type === "tool:end");
    expect(end).toMatchObject({ result: { content: "Shot.", media: [{ type: "image", media_type: "image/png", bytes: expect.any(Number) }] } });
    expect(JSON.stringify(events)).not.toContain(PNG.data.slice(0, 40));
  });

  it("keeps the session round-trippable", async () => {
    const { messages } = await runOnce({ content: "Shot.", media: [PNG] });
    expect(JSON.parse(JSON.stringify(messages))).toEqual(messages);
  });

  it("drops invalid media and tells the model", async () => {
    const bad = { type: "image", media_type: "image/bmp", data: "x" } as unknown as ToolResult["media"] extends (infer M)[] | undefined ? M : never; // deliberately invalid, to prove it is dropped
    const { sent, events } = await runOnce({ content: "Shot.", media: [bad, PNG] });
    const second = JSON.parse(sent[1] ?? "{}") as { messages: { content: unknown }[] };
    const block = (second.messages.at(-1)?.content as { content: string; media: unknown[] }[])[0];
    expect(block?.media).toEqual([PNG]);
    expect(block?.content).toContain("1 attached file(s) were dropped");
    expect(events.find((e) => e.type === "tool:end")).toMatchObject({ result: { media: [expect.any(Object)] } });
  });

  it("caps the number of files per result", async () => {
    const { sent } = await runOnce({ content: "Shot.", media: Array.from({ length: MAX_MEDIA_PER_RESULT + 2 }, () => PNG) });
    const second = JSON.parse(sent[1] ?? "{}") as { messages: { content: unknown }[] };
    const block = (second.messages.at(-1)?.content as { media: unknown[] }[])[0];
    expect(block?.media).toHaveLength(MAX_MEDIA_PER_RESULT);
  });

  it("sends a result with no media exactly as before", async () => {
    const { sent } = await runOnce({ content: "Shot." });
    expect(sent[1]).not.toContain('"media"');
  });
});
