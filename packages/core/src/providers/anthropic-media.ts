import type Anthropic from "@anthropic-ai/sdk";
import type { ToolResultBlock, ToolResultMedia } from "@tuttiai/types";

import { MEDIA_LIMITS, fitMedia, withNotes } from "./media-limits.js";

/** A tool_result content block the Messages API takes, which the pinned SDK does not type for PDFs. */
type ResultPart = Anthropic.TextBlockParam | Anthropic.ImageBlockParam | Anthropic.DocumentBlockParam;

function mediaPart(media: ToolResultMedia): ResultPart {
  if (media.type === "image") {
    return { type: "image", source: { type: "base64", media_type: media.media_type, data: media.data } };
  }
  return {
    type: "document",
    source: { type: "base64", media_type: media.media_type, data: media.data },
    ...(media.name !== undefined && { title: media.name }),
  };
}

/**
 * Map a tool result to a Messages API `tool_result` block. A result without
 * media is returned untouched; one with media carries its text and then each
 * image or PDF as native content blocks inside the result.
 *
 * @param block - The tool result.
 * @returns The block to send.
 */
export function toAnthropicToolResult(block: ToolResultBlock): Anthropic.ToolResultBlockParam {
  if (block.media === undefined) return block;
  const { media, ...rest } = block;
  const fitted = fitMedia(media, MEDIA_LIMITS.anthropic);
  const text = withNotes(block.content, fitted.notes);
  const parts: ResultPart[] = [...(text === "" ? [] : [{ type: "text" as const, text }]), ...fitted.accepted.map(mediaPart)];
  // The API accepts document blocks in tool_result content; SDK 0.39 only types text and image there.
  const content = parts as Anthropic.ToolResultBlockParam["content"];
  return { ...rest, content };
}
