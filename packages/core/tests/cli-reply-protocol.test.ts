/** The reply protocol shared by the Codex and Gemini CLI providers. */
import { describe, expect, it } from "vitest";
import type { ChatRequest } from "@tuttiai/types";

import {
  buildCliPrompt,
  buildCliSystemPrompt,
  buildStrictReplySchema,
  chunksOf,
  extractReplyObject,
  parseCliReply,
  toCliResponse,
} from "../src/providers/cli-reply-protocol.js";

const tool = { name: "get_weather", description: "Weather.", input_schema: { type: "object" } };
const withTools: ChatRequest = { model: "m", system: "Be brief.", messages: [{ role: "user", content: "hi" }], tools: [tool] };
const noTools: ChatRequest = { model: "m", messages: [{ role: "user", content: "hi" }] };

const call = (name: string, input_json: string): { name: string; input_json: string } => ({ name, input_json });
const reply = (fields: Record<string, unknown>): string => JSON.stringify(fields);

describe("buildStrictReplySchema", () => {
  it("makes every property required, forbids extras and enumerates tool names", () => {
    const schema: unknown = JSON.parse(buildStrictReplySchema(withTools));
    expect(schema).toEqual({
      type: "object",
      properties: {
        text: { type: "string" },
        tool_calls: {
          type: "array",
          items: {
            type: "object",
            properties: { name: { type: "string", enum: ["get_weather"] }, input_json: { type: "string" } },
            required: ["name", "input_json"],
            additionalProperties: false,
          },
        },
      },
      required: ["text", "tool_calls"],
      additionalProperties: false,
    });
  });

  it("drops tool_calls when no tool is offered", () => {
    const schema = JSON.parse(buildStrictReplySchema(noTools)) as { properties: object; required: string[] };
    expect(Object.keys(schema.properties)).toEqual(["text"]);
    expect(schema.required).toEqual(["text"]);
  });
});

describe("prompts", () => {
  it("puts the agent's prompt before the protocol, and the protocol alone when there is none", () => {
    expect(buildCliSystemPrompt(withTools)).toMatch(/^Be brief\.\n\n# How to reply[\s\S]*input_json/);
    expect(buildCliSystemPrompt(noTools)).toMatch(/^# How to reply/);
  });

  it("lets text sit beside tool calls, so a hand-off line is not dropped", () => {
    const prompt = buildCliSystemPrompt(withTools);
    expect(prompt).toContain('it may sit beside "tool_calls"');
    expect(prompt).not.toContain('leave "text" empty');
  });

  it("lists host tools only when offered", () => {
    expect(buildCliPrompt(withTools, withTools.messages)).toContain('# Host tools\n{"name":"get_weather"');
    expect(buildCliPrompt(noTools, noTools.messages)).not.toContain("# Host tools");
  });
});

describe("extractReplyObject", () => {
  it.each([
    ["a bare object", '{"text":"a"}'],
    ["a json fence", '```json\n{"text":"a"}\n```'],
    ["prose around it", 'Sure! {"text":"a"} Hope that helps.'],
  ])("reads %s", (_name, text) => {
    expect(extractReplyObject(text)).toEqual({ text: "a" });
  });

  it("returns undefined without an object", () => {
    expect(extractReplyObject("no json here")).toBeUndefined();
    expect(extractReplyObject("{broken")).toBeUndefined();
  });
});

describe("parseCliReply", () => {
  it("maps text and a tool call onto blocks with minted, prefixed ids", () => {
    const blocks = parseCliReply(reply({ text: "ok", tool_calls: [call("get_weather", '{"city":"Paris"}')] }), [tool], "toolu_x");
    expect(blocks).toHaveLength(2);
    expect(blocks?.[0]).toEqual({ type: "text", text: "ok" });
    expect(blocks?.[1]).toMatchObject({ type: "tool_use", name: "get_weather", input: { city: "Paris" } });
    expect(blocks?.[1]).toMatchObject({ id: expect.stringMatching(/^toolu_x_[0-9a-f-]{36}$/) as string });
  });

  it("accepts a fenced reply", () => {
    expect(parseCliReply('```json\n{"text":"hello"}\n```', undefined, "p")).toEqual([{ type: "text", text: "hello" }]);
  });

  it.each([
    ["an unknown tool", reply({ text: "", tool_calls: [call("rm_rf", "{}")] })],
    ["input_json that is not JSON", reply({ text: "", tool_calls: [call("get_weather", "{city")] })],
    ["input_json that is not an object", reply({ text: "", tool_calls: [call("get_weather", "[1]")] })],
    ["input given as an object", reply({ text: "", tool_calls: [{ name: "get_weather", input: {} }] })],
    ["no JSON at all", "I cannot do that"],
  ])("is malformed for %s", (_name, text) => {
    expect(parseCliReply(text, [tool], "p")).toBeUndefined();
  });
});

describe("toCliResponse and chunksOf", () => {
  it("stops for tool use and streams each block once, then usage", () => {
    const blocks = parseCliReply(reply({ text: "x", tool_calls: [call("get_weather", "{}")] }), [tool], "p") ?? [];
    const response = toCliResponse("id", blocks, { input_tokens: 1, output_tokens: 2 });
    expect(response.stop_reason).toBe("tool_use");
    expect([...chunksOf(response)].map((c) => c.type)).toEqual(["text", "tool_use", "usage"]);
  });
});
