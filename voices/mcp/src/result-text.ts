/** Most characters of text the voice keeps from one MCP tool result. */
export const MAX_RESULT_CHARS = 100_000;

/** The text of a result is cut here, so the model and a reader can see that it was. */
const TRUNCATION_MARKER = `\n[output truncated at ${MAX_RESULT_CHARS} characters by the MCP voice]`;

/** A content block as an MCP server sends it: only `text` blocks carry text. */
interface ContentBlock {
  type: string;
  text?: string;
}

/**
 * Join the text blocks of a tool result with newlines, stopping at
 * {@link MAX_RESULT_CHARS}. The cap is applied while collecting, so a hostile
 * or broken server cannot make the voice build a string of any size before the
 * runtime's own truncation sees it. Anything over the cap is replaced by a
 * marker line.
 *
 * @param blocks - The `content` array of an MCP `CallToolResult`.
 * @returns The text, or an empty string when there was none.
 */
export function collectText(blocks: readonly ContentBlock[]): string {
  const parts: string[] = [];
  let length = 0;
  for (const block of blocks) {
    if (block.type !== "text" || typeof block.text !== "string") continue;
    const separator = parts.length === 0 ? 0 : 1;
    const room = MAX_RESULT_CHARS - length - separator;
    if (block.text.length > room) {
      parts.push(block.text.slice(0, Math.max(room, 0)));
      return parts.join("\n") + TRUNCATION_MARKER;
    }
    parts.push(block.text);
    length += separator + block.text.length;
  }
  return parts.join("\n");
}
