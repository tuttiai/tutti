import { ToolResultMediaSchema } from "@tuttiai/types";
import type { ToolResult, ToolResultMedia } from "@tuttiai/types";

/** The most images and PDFs one tool result may carry. More is almost always a loop, and each costs the model tokens. */
export const MAX_MEDIA_PER_RESULT = 8;

/**
 * Check the media a tool returned. Tools are third-party code, so a block that
 * is not a valid image or PDF, or that is past the cap, is dropped and the
 * model is told in the result's text, rather than failing the provider request
 * and every request after it.
 *
 * @param result - A tool result, whose `media` may be anything.
 * @returns The result with only valid media, and a note when blocks were dropped.
 */
export function checkResultMedia(result: ToolResult): ToolResult {
  const raw: unknown = result.media;
  if (raw === undefined) return result;
  const { media: _dropped, ...rest } = result;
  const items: unknown[] = Array.isArray(raw) ? raw : [];
  const valid: ToolResultMedia[] = [];
  for (const item of items) {
    const parsed = ToolResultMediaSchema.safeParse(item);
    if (parsed.success && valid.length < MAX_MEDIA_PER_RESULT) valid.push(parsed.data);
  }
  const dropped = Array.isArray(raw) ? items.length - valid.length : 1;
  const content = dropped > 0
    ? `${result.content}\n[${String(dropped)} attached file(s) were dropped: each must be a base64 image (png, jpeg, gif, webp) or PDF, at most ${String(MAX_MEDIA_PER_RESULT)} per result.]`
    : result.content;
  return { ...rest, content, ...(valid.length > 0 && { media: valid }) };
}
