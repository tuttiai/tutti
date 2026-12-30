/**
 * Control characters, and the invisible and bidirectional-override characters that can hide or
 * reorder text. Newlines and tabs are among them: every value a tool shows sits on one line.
 */
const UNSAFE = /[\u0000-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFE00-\uFE0F\uFEFF\uFFF9-\uFFFB\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

/**
 * The first `end` UTF-16 units of `text`, without a lone high surrogate at the cut, so an emoji is
 * never split in half.
 *
 * @param text - The text.
 * @param end - The most units to keep.
 * @returns The start of the text.
 */
export function safeSlice(text: string, end: number): string {
  const cut = text.slice(0, Math.max(0, end));
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/**
 * One value from Google as safe single-line text: control, invisible and bidirectional-override
 * characters become spaces, runs of whitespace collapse, `\` and `|` are escaped so a value cannot
 * add a column, and the result is cut at `limit` with an ellipsis. Request paths, user agents, labels and
 * payloads all come from whoever calls the service, so every one passes here.
 *
 * @param value - The value. Anything but a string is shown as an empty string.
 * @param limit - The most characters to keep.
 * @returns The cleaned, shortened text.
 *
 * @example
 * clean("a\nb | c", 20); // "a b \\| c"
 */
export function clean(value: unknown, limit: number): string {
  if (typeof value !== "string") return "";
  const flat = value.replace(UNSAFE, " ").replace(/\s+/g, " ").trim().replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
  return flat.length <= limit ? flat : `${safeSlice(flat, limit - 1)}…`;
}

/**
 * A URL without its query string and fragment, which carry tokens and personal data, cleaned as
 * single-line text.
 *
 * @param value - The URL text.
 * @param limit - The most characters to keep.
 * @returns The URL up to `?` or `#`.
 */
export function cleanUrl(value: unknown, limit: number): string {
  if (typeof value !== "string") return "";
  const cut = value.search(/[?#]/);
  return clean(cut === -1 ? value : value.slice(0, cut), limit);
}

/**
 * A timestamp as `YYYY-MM-DD HH:MM:SSZ`. Anything that is not a date shows as `?`.
 *
 * @param value - An RFC 3339 timestamp from Google.
 * @returns The compact form.
 */
export function when(value: unknown): string {
  if (typeof value !== "string") return "?";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "?" : `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 19)}Z`;
}

/**
 * Text as one line without escaping: unsafe characters become spaces, whitespace collapses, and
 * the result is cut at `limit`. For the last field of a line, such as a JSON payload, where `|`
 * and `\` carry no meaning and escaping would only damage the JSON.
 *
 * @param value - The text. Anything but a string is shown as an empty string.
 * @param limit - The most characters to keep.
 * @returns The flattened, shortened text.
 */
export function flat(value: unknown, limit: number): string {
  if (typeof value !== "string") return "";
  const one = value.replace(UNSAFE, " ").replace(/\s+/g, " ").trim();
  return one.length <= limit ? one : `${safeSlice(one, limit - 1)}…`;
}

/** Room kept for the truncation marker. */
const MARKER_ROOM = 40;

/**
 * Hard-cap a result. When the text is longer than `max`, it is cut at a line end where one is
 * near, and ends with `… truncated (N more)`, N being the characters left out. The marker is
 * counted: the result is never longer than `max`.
 *
 * @param text - The result.
 * @param max - The most characters it may have.
 * @param footer - Text kept whole after the cut, such as a permalink. It counts towards `max`.
 * @returns The text, or its start, the marker and the footer.
 */
export function cap(text: string, max: number, footer = ""): string {
  const whole = footer === "" ? text : `${text}\n${footer}`;
  if (whole.length <= max) return whole;
  const footerRoom = footer === "" ? 0 : footer.length + 1;
  const keep = Math.max(0, max - MARKER_ROOM - footerRoom);
  let cut = safeSlice(text, keep);
  const lastBreak = cut.lastIndexOf("\n");
  if (lastBreak > keep / 2) cut = cut.slice(0, lastBreak);
  const marker = `… truncated (${String(text.length - cut.length)} more)`;
  return safeSlice(`${cut}\n${marker}${footer === "" ? "" : `\n${footer}`}`, max);
}
