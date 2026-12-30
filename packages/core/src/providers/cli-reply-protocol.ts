import { randomUUID } from "node:crypto";

import { z } from "zod";
import type { ChatRequest, ChatResponse, ContentBlock, StreamChunk, TokenUsage, ToolDefinition } from "@tuttiai/types";

import { describeTool, hasTools, oneLinePerMessage } from "./cli-prompt-parts.js";
import type { ShownMessage } from "./claude-code-media.js";

/*
 * Codex and Gemini CLIs run their own agent loop, so as with Claude Code every
 * native tool is switched off and the model answers with one JSON object that
 * either holds the final text or asks the host to run Tutti's tools. Unlike
 * Claude's protocol, a tool's input travels as a JSON *string* (`input_json`):
 * OpenAI's strict structured output forbids free-form objects, and one shape
 * for both providers keeps the parsing in one place.
 */

const TOOL_PROTOCOL = `# How to reply
Reply with exactly one JSON object and nothing else: {"text": string, "tool_calls": [{"name": string, "input_json": string}]}.

You cannot call any tool directly. The host tools listed in the prompt are run by the host: to use one, add it to "tool_calls", with "input_json" holding the tool's input serialised as a JSON string. "text" is the only text the host receives, so any plan, progress line or hand-off your instructions ask for goes there, and it may sit beside "tool_calls". The host runs the calls and sends you their results in the next turn as "tool_result" blocks. When you have the final answer, put it in "text" and leave "tool_calls" empty. A reply with an empty "text" and no "tool_calls" gives the host nothing.`;

const TEXT_PROTOCOL = `# How to reply
Reply with exactly one JSON object and nothing else: {"text": string}, with your answer in "text".`;

/**
 * The system prompt for one call: the agent's own prompt, then the reply protocol.
 *
 * @param request - The chat request being served.
 * @returns The text written to the CLI's system-prompt file.
 */
export function buildCliSystemPrompt(request: ChatRequest): string {
  const protocol = hasTools(request) ? TOOL_PROTOCOL : TEXT_PROTOCOL;
  const own = request.system?.trim();
  return own ? `${own}\n\n${protocol}` : protocol;
}

/**
 * The prompt written to stdin: the host tools, then the whole conversation.
 * Every call is stateless, so the transcript carries all prior turns.
 *
 * @param request - The chat request being served.
 * @param shown - The messages as shown, with media already replaced by labels.
 * @returns The text written to the CLI's stdin.
 */
export function buildCliPrompt(request: ChatRequest, shown: readonly ShownMessage[]): string {
  const parts: string[] = [];
  if (hasTools(request)) {
    const tools = (request.tools ?? []).map(describeTool);
    parts.push(`# Host tools\n${tools.map((tool) => JSON.stringify(tool)).join("\n")}`);
  }
  parts.push(
    "# Conversation\n" +
      'The conversation so far, oldest first, one message per line. "tool_use" blocks are host tool calls you made; ' +
      '"tool_result" blocks are what the host returned. Reply to the latest message as the assistant.\n\n' +
      oneLinePerMessage(shown),
  );
  return parts.join("\n\n");
}

/**
 * JSON Schema for the reply in OpenAI strict mode: every property required,
 * no extra properties, and tool names an enum so the model cannot ask for a
 * tool that does not exist. `tool_calls` is left out when no tool is offered.
 *
 * @param request - The chat request being served.
 * @returns The schema, serialised.
 */
export function buildStrictReplySchema(request: ChatRequest): string {
  const names = (request.tools ?? []).map((tool) => tool.name);
  const properties: Record<string, unknown> = { text: { type: "string" } };
  if (names.length > 0) {
    properties["tool_calls"] = {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string", enum: names }, input_json: { type: "string" } },
        required: ["name", "input_json"],
        additionalProperties: false,
      },
    };
  }
  return JSON.stringify({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
}

const ReplySchema = z.object({
  text: z.string().default(""),
  tool_calls: z.array(z.object({ name: z.string(), input_json: z.string() })).default([]),
});
const ToolInputSchema = z.record(z.string(), z.unknown());

/**
 * Pull the reply object out of a model's text, tolerating a Markdown code
 * fence or a sentence around it: the outermost `{` to the last `}`.
 *
 * @param text - What the model wrote.
 * @returns The parsed value, or `undefined` when there is no JSON object.
 */
export function extractReplyObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1)) as unknown; // validated by ReplySchema before use
  } catch {
    return undefined;
  }
}

/**
 * Turn the model's reply into Tutti content blocks. Tool call ids are minted
 * here, never taken from the model, so they are always unique.
 *
 * @param reply - The reply text the CLI returned.
 * @param tools - The tools offered on this call.
 * @param idPrefix - Prefix of the minted ids, distinct per provider.
 * @returns The blocks, or `undefined` when the reply is malformed.
 */
export function parseCliReply(
  reply: string,
  tools: ToolDefinition[] | undefined,
  idPrefix: string,
): ContentBlock[] | undefined {
  const parsed = ReplySchema.safeParse(extractReplyObject(reply));
  if (!parsed.success) return undefined;
  const offered = new Set((tools ?? []).map((tool) => tool.name));
  const blocks: ContentBlock[] = [];
  const text = parsed.data.text.trim();
  if (text) blocks.push({ type: "text", text });
  for (const call of parsed.data.tool_calls) {
    const input = parseToolInput(call.input_json);
    if (!offered.has(call.name) || input === undefined) return undefined;
    blocks.push({ type: "tool_use", id: `${idPrefix}_${randomUUID()}`, name: call.name, input });
  }
  return blocks;
}

function parseToolInput(json: string): Record<string, unknown> | undefined {
  try {
    const parsed = ToolInputSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Assemble a chat response from parsed blocks.
 *
 * @param id - The response id.
 * @param content - The blocks from {@link parseCliReply}.
 * @param usage - Token usage.
 * @returns The response.
 */
export function toCliResponse(id: string, content: ContentBlock[], usage: TokenUsage): ChatResponse {
  return {
    id,
    content,
    stop_reason: content.some((block) => block.type === "tool_use") ? "tool_use" : "end_turn",
    usage,
  };
}

/**
 * Stream wrapper shared by the CLI providers: the CLI's reply arrives whole,
 * so each block is yielded once, then usage.
 *
 * @param response - The finished reply.
 * @returns Text, then each tool call, then usage.
 */
export function* chunksOf(response: ChatResponse): Generator<StreamChunk> {
  for (const block of response.content) {
    if (block.type === "text") yield { type: "text", text: block.text };
    if (block.type === "tool_use") {
      yield { type: "tool_use", tool: { id: block.id, name: block.name, input: block.input } };
    }
  }
  yield { type: "usage", usage: response.usage, stop_reason: response.stop_reason };
}
