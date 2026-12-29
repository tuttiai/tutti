import { describeToolResultMedia } from "@tuttiai/types";
import type { ToolResultMedia } from "@tuttiai/types";

/** The most one tool result may carry to a provider, measured in base64 characters. */
export interface MediaLimits {
  /** Largest accepted image. */
  image_chars: number;
  /** Largest accepted PDF. */
  document_chars: number;
}

const MB = 1024 * 1024;

/*
 * Every provider's limits live here, so a change in one API is one edit.
 * Sizes are base64 lengths, which is what the APIs count and what a request
 * carries. A block over its limit is replaced by a note to the model; sending
 * it would fail the whole request and, since the block stays in the history,
 * every request after it.
 */
export const MEDIA_LIMITS = {
  /** Anthropic Messages API: 5 MB per image, 32 MB per request for PDFs. */
  anthropic: { image_chars: 5 * MB, document_chars: 32 * MB },
  /** The Claude Code CLI forwards to the same API. */
  claude_code: { image_chars: 5 * MB, document_chars: 32 * MB },
  /** OpenAI Chat Completions: 20 MB per image, 32 MB per PDF. */
  openai: { image_chars: 20 * MB, document_chars: 32 * MB },
  /** OpenRouter passes media to the routed model; stay under the strictest common ceiling. */
  openrouter: { image_chars: 20 * MB, document_chars: 32 * MB },
  /** Gemini inline data: the whole request must stay under 20 MB. */
  gemini: { image_chars: 15 * MB, document_chars: 15 * MB },
} as const satisfies Record<string, MediaLimits>;

/** The media a provider will send, and a note for each block it will not. */
export interface FittedMedia {
  accepted: ToolResultMedia[];
  /** One line per refused block, for the model to read. */
  notes: string[];
}

/**
 * Split a result's media into what a provider accepts and notes for the rest.
 *
 * @param media - The blocks a tool returned, if any.
 * @param limits - The provider's limits from {@link MEDIA_LIMITS}.
 * @returns The blocks to send and a note for each block left out.
 */
export function fitMedia(media: readonly ToolResultMedia[] | undefined, limits: MediaLimits): FittedMedia {
  const fitted: FittedMedia = { accepted: [], notes: [] };
  for (const block of media ?? []) {
    const max = block.type === "image" ? limits.image_chars : limits.document_chars;
    if (block.data.length <= max) {
      fitted.accepted.push(block);
    } else {
      fitted.notes.push(
        `${describeToolResultMedia(block)} was not shown: it is over the ${String(Math.floor(max / MB))} MB this provider accepts.`,
      );
    }
  }
  return fitted;
}

/**
 * Append notes to a tool result's text.
 *
 * @param text - The result's text.
 * @param notes - Lines to add, possibly none.
 * @returns The text, unchanged when there are no notes.
 */
export function withNotes(text: string, notes: readonly string[]): string {
  return notes.length === 0 ? text : `${text}\n${notes.join("\n")}`;
}
