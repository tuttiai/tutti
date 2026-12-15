import { randomUUID } from "node:crypto";

import type { Content, Part } from "@google/generative-ai";
import type { ChatMessage, ToolResultBlock } from "@tuttiai/types";

import { MEDIA_LIMITS, fitMedia, withNotes } from "./media-limits.js";

/**
 * Mint a tool-call id for a Gemini function call. Gemini's API carries no call
 * ids, and the function name is not unique within a turn (two parallel calls to
 * one function share it), so each call gets its own id.
 *
 * @returns A fresh, unique id.
 */
export function newGeminiToolCallId(): string {
  return `gemini_call_${randomUUID()}`;
}

function toArgs(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input)
    ? Object.fromEntries(Object.entries(input))
    : {};
}

/** Map every tool-call id in the history to the function name it called. */
function toolNamesById(messages: readonly ChatMessage[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const msg of messages) {
    if (msg.role !== "assistant" || typeof msg.content === "string") continue;
    for (const block of msg.content) {
      if (block.type === "tool_use") names.set(block.id, block.name);
    }
  }
  return names;
}

/**
 * A result's text, with a note for each file left out. Its accepted images and
 * PDFs are appended to `media` as inline data, led by a text part naming the
 * call, since a Gemini `functionResponse` carries only JSON.
 */
function resultText(block: ToolResultBlock, media: Part[]): string {
  if (block.media === undefined) return block.content;
  const fitted = fitMedia(block.media, MEDIA_LIMITS.gemini);
  if (fitted.accepted.length > 0) media.push({ text: `Files returned by tool call ${block.tool_use_id}:` });
  for (const m of fitted.accepted) media.push({ inlineData: { mimeType: m.media_type, data: m.data } });
  return withNotes(block.content, fitted.notes);
}

/**
 * Convert Tutti messages to Gemini contents. Gemini matches a
 * `functionResponse` to its call by function name and order, not by id, so the
 * name is recovered from the matching `tool_use` in the history. An id with no
 * match in the history is sent as the name, which is what sessions saved before
 * calls had unique ids hold.
 *
 * @param messages - The conversation so far.
 * @returns The contents to send.
 */
export function toGeminiContents(messages: readonly ChatMessage[]): Content[] {
  const names = toolNamesById(messages);
  const contents: Content[] = [];
  for (const msg of messages) {
    const parts: Part[] = [];
    if (typeof msg.content === "string") {
      parts.push({ text: msg.content });
    } else {
      const media: Part[] = [];
      for (const block of msg.content) {
        if (msg.role === "user" && block.type === "tool_result") {
          const name = names.get(block.tool_use_id) ?? block.tool_use_id;
          parts.push({ functionResponse: { name, response: { content: resultText(block, media) } } });
        } else if (msg.role === "assistant" && block.type === "text") {
          parts.push({ text: block.text });
        } else if (msg.role === "assistant" && block.type === "tool_use") {
          parts.push({ functionCall: { name: block.name, args: toArgs(block.input) } });
        }
      }
      // After every functionResponse, so the responses stay matched to their calls by order.
      parts.push(...media);
    }
    if (parts.length > 0) contents.push({ role: msg.role === "user" ? "user" : "model", parts });
  }
  return contents;
}
