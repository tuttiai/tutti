import type { ToolResultBlock, ToolResultMedia } from "@tuttiai/types";

/** A small valid image. The bytes are not a real PNG; nothing here decodes them. */
export const PNG: ToolResultMedia = { type: "image", media_type: "image/png", data: "iVBORw0KGgoAAAANSUhEUg".repeat(200) };
/** A small valid PDF block. */
export const PDF: ToolResultMedia = { type: "document", media_type: "application/pdf", data: "JVBERi0xLjQK".repeat(100), name: "report.pdf" };

/** A tool result block carrying the given media. */
export function resultWith(media: ToolResultMedia[], id = "t1", content = "Screenshot taken."): ToolResultBlock {
  return { type: "tool_result", tool_use_id: id, content, media };
}

/** An image whose base64 is `chars` long. */
export function imageOfChars(chars: number): ToolResultMedia {
  return { type: "image", media_type: "image/png", data: "A".repeat(chars) };
}
