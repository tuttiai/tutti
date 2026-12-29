import { base64Bytes, describeToolResultMedia, summariseToolResultMedia } from "@tuttiai/types";
import type { ChatMessage, ChatRequest, ToolResultBlock, ToolResultMedia } from "@tuttiai/types";

/** Tokens an image costs a model whatever its size, near enough for deciding when to shorten history. */
const IMAGE_TOKENS = 1600;
/** A PDF page costs a few thousand tokens and a page is tens of KB, so about one token per this many bytes. */
const PDF_BYTES_PER_TOKEN = 30;
const CHARS_PER_TOKEN = 4;

/**
 * The prompt-size estimate for one media block, in characters, so it adds to
 * the text estimate. Counting the base64 itself would overstate an image by
 * an order of magnitude and trim history far too early.
 *
 * @param media - The block.
 * @returns Estimated characters.
 */
export function mediaChars(media: ToolResultMedia): number {
  const tokens = media.type === "image" ? IMAGE_TOKENS : Math.ceil(base64Bytes(media.data) / PDF_BYTES_PER_TOKEN);
  return tokens * CHARS_PER_TOKEN;
}

/**
 * A copy of a tool result with its media removed and a note saying so, so a
 * long run does not re-send every screenshot on every turn.
 *
 * @param block - A tool result that carries media.
 * @returns The result without media.
 */
export function dropMedia(block: ToolResultBlock): ToolResultBlock {
  const { media, ...rest } = block;
  const labels = (media ?? []).map((m) => describeToolResultMedia(m)).join(" ");
  return { ...rest, content: `${block.content}\n[Removed to save context: ${labels}. Call the tool again to see it.]` };
}

/**
 * A copy of a message that is safe to serialise into text: media blocks become
 * summaries, so no base64 reaches a summary prompt or a log.
 *
 * @param message - Any message.
 * @returns The message with each tool result's media summarised, unchanged when it carries none.
 */
export function textSafeMessage(message: ChatMessage): unknown {
  if (typeof message.content === "string") return message;
  if (!message.content.some((b) => b.type === "tool_result" && b.media !== undefined)) return message;
  const content = message.content.map((b) => {
    if (b.type !== "tool_result" || b.media === undefined) return b;
    const { media, ...rest } = b;
    return { ...rest, media: summariseToolResultMedia(media) };
  });
  return { ...message, content };
}

/**
 * The request as an event or log may carry it: each tool result's media is
 * replaced by a one-line label in its text, so no base64 is emitted. A request
 * with no media is returned as it is.
 *
 * @param request - The request about to be sent to the provider.
 * @returns A request with no media data in it.
 */
export function requestForEvent(request: ChatRequest): ChatRequest {
  const hasMedia = request.messages.some(
    (m) => typeof m.content !== "string" && m.content.some((b) => b.type === "tool_result" && b.media !== undefined),
  );
  if (!hasMedia) return request;
  const messages = request.messages.map((m): ChatMessage => {
    if (typeof m.content === "string") return m;
    return {
      ...m,
      content: m.content.map((b) => {
        if (b.type !== "tool_result" || b.media === undefined) return b;
        const { media, ...rest } = b;
        return { ...rest, content: `${b.content}\n[attached: ${media.map((x) => describeToolResultMedia(x)).join(" ")}]` };
      }),
    };
  });
  return { ...request, messages };
}
