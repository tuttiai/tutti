/**
 * Image and PDF content a tool can return next to its text, so the model can
 * look at a screenshot or read a document a voice produced.
 *
 * The text in `ToolResult.content` stays the one thing logs, events,
 * PromptGuard, trimming and redaction see. Media rides beside it and is only
 * ever read by a provider building a request. Everything that reports a
 * result outwards goes through {@link summariseToolResultMedia}, so base64 is
 * never written to an event, a log or telemetry.
 *
 * @module
 */

import { z } from "zod";

/** Image formats every supported provider accepts. */
export const ToolResultImageTypeSchema = z.enum(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const Base64 = z
  .string()
  .min(1)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/, "must be standard base64 with no data: prefix and no whitespace");

/** An image returned by a tool. `data` is base64, without a `data:` prefix. */
export const ToolResultImageSchema = z.object({
  type: z.literal("image"),
  media_type: ToolResultImageTypeSchema,
  data: Base64,
});

/** A PDF returned by a tool. `data` is base64, without a `data:` prefix. */
export const ToolResultDocumentSchema = z.object({
  type: z.literal("document"),
  media_type: z.literal("application/pdf"),
  data: Base64,
  /** A file name shown to the model, for providers that take one. */
  name: z.string().min(1).max(255).optional(),
});

/** One image or PDF in a tool result. */
export const ToolResultMediaSchema = z.discriminatedUnion("type", [
  ToolResultImageSchema,
  ToolResultDocumentSchema,
]);

/** One image or PDF in a tool result. Derived from {@link ToolResultMediaSchema}. */
export type ToolResultMedia = z.infer<typeof ToolResultMediaSchema>;

/**
 * What an event, log or stored record carries in place of a media block: its
 * kind, format and size, never its bytes.
 */
export interface ToolResultMediaSummary {
  type: ToolResultMedia["type"];
  media_type: ToolResultMedia["media_type"];
  /** Decoded size in bytes. */
  bytes: number;
  name?: string;
}

/**
 * A tool result as events report it: the text and the error flag, with media
 * summarised. See {@link toToolEndResult}.
 */
export interface ToolEndResult {
  content: string;
  is_error?: boolean;
  media?: ToolResultMediaSummary[];
}

/**
 * The decoded size of a base64 string.
 *
 * @param data - Base64 text.
 * @returns Bytes the text decodes to.
 */
export function base64Bytes(data: string): number {
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((data.length * 3) / 4) - padding);
}

/**
 * Describe each media block by kind, format and size.
 *
 * @param media - The blocks to describe.
 * @returns One summary per block, carrying no data.
 */
export function summariseToolResultMedia(media: readonly ToolResultMedia[]): ToolResultMediaSummary[] {
  return media.map((m) => ({
    type: m.type,
    media_type: m.media_type,
    bytes: base64Bytes(m.data),
    ...(m.type === "document" && m.name !== undefined && { name: m.name }),
  }));
}

/**
 * A short label for a media block, safe to log or show to a model:
 * `[image image/png 182 KB]`.
 *
 * @param media - A block or its summary.
 * @returns The label.
 */
export function describeToolResultMedia(media: ToolResultMedia | ToolResultMediaSummary): string {
  const bytes = "bytes" in media ? media.bytes : base64Bytes(media.data);
  const name = media.type === "document" && media.name !== undefined ? ` ${media.name}` : "";
  return `[${media.type} ${media.media_type}${name} ${formatBytes(bytes)}]`;
}

/**
 * A byte count in KB or MB.
 *
 * @param bytes - The count.
 * @returns For example `182 KB` or `1.5 MB`.
 */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

/**
 * Turn a tool result into the form events carry: the same text and error
 * flag, with any media summarised.
 *
 * @param result - The tool result, which may hold media.
 * @returns The result with no base64 in it.
 */
export function toToolEndResult(result: { content: string; is_error?: boolean; media?: readonly ToolResultMedia[] }): ToolEndResult {
  return {
    content: result.content,
    ...(result.is_error !== undefined && { is_error: result.is_error }),
    ...(result.media !== undefined && result.media.length > 0 && { media: summariseToolResultMedia(result.media) }),
  };
}
