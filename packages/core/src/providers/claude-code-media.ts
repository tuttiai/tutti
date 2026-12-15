import { describeToolResultMedia } from "@tuttiai/types";
import type { ChatMessage, ContentBlock, ToolResultBlock, ToolResultMedia } from "@tuttiai/types";

import { MEDIA_LIMITS, fitMedia } from "./media-limits.js";

/*
 * The CLI reads a text prompt from stdin, which cannot carry an image. Its
 * `stream-json` input can: one user message whose content holds the prompt
 * text and then image and document blocks. So a call whose messages carry
 * media switches to that input and a call without media does not change.
 *
 * In the prompt text each media block is replaced by a short label naming the
 * attachment ("Attachment 2"), and the block itself follows the text in the
 * same user message, so the model can tell which result it belongs to.
 */

/** A tool result as shown in the prompt text: its media replaced by labels. */
export type ShownResult = Omit<ToolResultBlock, "media"> & { attachments: string[] };
/** A block as shown in the prompt text. */
export type ShownBlock = ContentBlock | ShownResult;
/** A message as shown in the prompt text. */
export interface ShownMessage {
  role: ChatMessage["role"];
  content: string | ShownBlock[];
}

/** One image or PDF sent beside the prompt text. */
export interface Attachment {
  n: number;
  media: ToolResultMedia;
}

/** The messages as the prompt text shows them, and the media to send beside it. */
export interface Attached {
  shown: ShownMessage[];
  attachments: Attachment[];
}

/**
 * Replace each tool result's media with labels, and collect the media that
 * fits the CLI's limits. Messages with no media are returned as they are, so
 * a text-only prompt is byte-for-byte what it always was.
 *
 * @param messages - The messages going into one prompt.
 * @returns The messages to serialise into the prompt text, and the attachments to send.
 */
export function attachMedia(messages: readonly ChatMessage[]): Attached {
  const attachments: Attachment[] = [];
  const shown = messages.map((message): ShownMessage => {
    if (typeof message.content === "string" || !message.content.some(hasMedia)) return message;
    return {
      role: message.role,
      content: message.content.map((block) =>
        block.type === "tool_result" && block.media !== undefined ? labelled(block, attachments) : block,
      ),
    };
  });
  return { shown, attachments };
}

function hasMedia(block: ContentBlock): boolean {
  return block.type === "tool_result" && block.media !== undefined;
}

function labelled(block: ToolResultBlock, attachments: Attachment[]): ShownResult {
  const { media, ...rest } = block;
  const fitted = fitMedia(media, MEDIA_LIMITS.claude_code);
  const labels = fitted.accepted.map((m) => {
    const n = attachments.length + 1;
    attachments.push({ n, media: m });
    return `Attachment ${String(n)}: ${describeToolResultMedia(m)}`;
  });
  return { ...rest, attachments: [...labels, ...fitted.notes] };
}

function nativeBlock(media: ToolResultMedia): Record<string, unknown> {
  const source = { type: "base64", media_type: media.media_type, data: media.data };
  if (media.type === "image") return { type: "image", source };
  return { type: "document", source, ...(media.name !== undefined && { title: media.name }) };
}

/**
 * The stdin for `--input-format stream-json`: one user message holding the
 * prompt text and then each attachment, labelled to match the text.
 *
 * @param text - The prompt text, as written for text input.
 * @param attachments - The media to send with it.
 * @returns One line of JSON, newline-terminated.
 */
export function buildStreamInput(text: string, attachments: readonly Attachment[]): string {
  const content: Record<string, unknown>[] = [{ type: "text", text }];
  for (const a of attachments) {
    content.push({ type: "text", text: `Attachment ${String(a.n)}:` }, nativeBlock(a.media));
  }
  return `${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`;
}

/**
 * Reduce the stdout of a `stream-json` run to its final `result` object, the
 * same object `--output-format json` prints, so the usual parsing applies.
 *
 * @param stdout - Everything the CLI printed, one JSON object per line.
 * @returns The result line, or the input unchanged when there is none.
 */
export function resultLine(stdout: string): string {
  const lines = stdout.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines.at(i)?.trim() ?? "";
    if (line.startsWith("{") && line.includes('"type":"result"') && isResult(line)) return line;
  }
  return stdout;
}

function isResult(line: string): boolean {
  try {
    const parsed: unknown = JSON.parse(line);
    return typeof parsed === "object" && parsed !== null && Reflect.get(parsed, "type") === "result";
  } catch {
    return false;
  }
}
