import type OpenAI from "openai";
import type { ContentBlock, ToolResultBlock, ToolResultMedia } from "@tuttiai/types";

import { fitMedia, withNotes } from "./media-limits.js";
import type { MediaLimits } from "./media-limits.js";

type Part = OpenAI.ChatCompletionContentPart;

function toPart(media: ToolResultMedia): Part {
  const url = `data:${media.media_type};base64,${media.data}`;
  if (media.type === "image") return { type: "image_url", image_url: { url } };
  return { type: "file", file: { filename: media.name ?? "document.pdf", file_data: url } };
}

function attachedNote(count: number): string {
  return `[${String(count)} attached file${count === 1 ? "" : "s"} follow${count === 1 ? "s" : ""} in the next user message]`;
}

/**
 * Map the tool results of one user turn to chat-completions messages.
 *
 * The API accepts only text in a `tool` message, so each result's text goes
 * there and its images and PDFs follow in one user message, after every tool
 * message (they must stay together, directly after the assistant's calls).
 * Each file is labelled with the id of the tool call it came from. A result
 * without media produces exactly the message it always did.
 *
 * @param blocks - The content blocks of a user message; other blocks are ignored.
 * @param limits - The provider's media limits.
 * @returns The tool messages, then a user message when any media was sent.
 */
export function toolResultMessages(
  blocks: readonly ContentBlock[],
  limits: MediaLimits,
): OpenAI.ChatCompletionMessageParam[] {
  const messages: OpenAI.ChatCompletionMessageParam[] = [];
  const followUp: Part[] = [];
  for (const block of blocks) {
    if (block.type !== "tool_result") continue;
    messages.push({ role: "tool", tool_call_id: block.tool_use_id, content: toolText(block, limits, followUp) });
  }
  if (followUp.length > 0) messages.push({ role: "user", content: followUp });
  return messages;
}

function toolText(block: ToolResultBlock, limits: MediaLimits, followUp: Part[]): string {
  if (block.media === undefined) return block.content;
  const fitted = fitMedia(block.media, limits);
  if (fitted.accepted.length > 0) {
    followUp.push({ type: "text", text: `Files returned by tool call ${block.tool_use_id}:` });
    followUp.push(...fitted.accepted.map(toPart));
  }
  const notes = fitted.accepted.length > 0 ? [attachedNote(fitted.accepted.length), ...fitted.notes] : fitted.notes;
  return withNotes(block.content, notes);
}
