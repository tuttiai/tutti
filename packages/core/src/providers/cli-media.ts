import { describeToolResultMedia } from "@tuttiai/types";
import type { ChatMessage, ContentBlock, ToolResultBlock } from "@tuttiai/types";

import type { Attachment, ShownMessage, ShownResult } from "./claude-code-media.js";
import { fitMedia } from "./media-limits.js";
import type { MediaLimits } from "./media-limits.js";

/** The messages as the prompt shows them, and the images that go beside it. */
export interface ShownWithImages {
  shown: ShownMessage[];
  images: Attachment[];
}

/**
 * Replace each tool result's media with a label for the prompt. Images that
 * fit `limits` are collected for the provider to attach when `attach_images`
 * is true; everything else (PDFs always, images when the CLI cannot take
 * them) is replaced by a note saying it was not shown, so the model never
 * answers as though it had seen it.
 *
 * @param messages - The messages going into one prompt.
 * @param limits - Image limits for the provider, or `undefined` when it attaches nothing.
 * @returns The messages to serialise and the images to attach.
 */
export function showMedia(messages: readonly ChatMessage[], limits: MediaLimits | undefined): ShownWithImages {
  const images: Attachment[] = [];
  const shown = messages.map((message): ShownMessage => {
    if (typeof message.content === "string" || !message.content.some(hasMedia)) return message;
    return {
      role: message.role,
      content: message.content.map((block) =>
        block.type === "tool_result" && block.media !== undefined ? labelled(block, limits, images) : block,
      ),
    };
  });
  return { shown, images };
}

function hasMedia(block: ContentBlock): boolean {
  return block.type === "tool_result" && block.media !== undefined;
}

function labelled(block: ToolResultBlock, limits: MediaLimits | undefined, images: Attachment[]): ShownResult {
  const { media, ...rest } = block;
  const notes: string[] = [];
  const labels: string[] = [];
  const usable = (media ?? []).filter((m) => {
    if (limits !== undefined && m.type === "image") return true;
    notes.push(`${describeToolResultMedia(m)} was not shown: this provider cannot receive it.`);
    return false;
  });
  const fitted = limits === undefined ? { accepted: [], notes: [] } : fitMedia(usable, limits);
  for (const m of fitted.accepted) {
    const n = images.length + 1;
    images.push({ n, media: m });
    labels.push(`Attachment ${String(n)}: ${describeToolResultMedia(m)}`);
  }
  return { ...rest, attachments: [...labels, ...notes, ...fitted.notes] };
}
