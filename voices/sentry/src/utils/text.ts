/**
 * Control characters, and the invisible and bidirectional-override characters that can hide or
 * reorder text. Newlines and tabs are among them: every value a tool shows sits on one line.
 */
const UNSAFE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]/g;

/**
 * One value from Sentry as safe single-line text: control, invisible and bidirectional-override
 * characters become spaces, runs of whitespace collapse, `\` and `|` are escaped so a value cannot
 * add a column, and the result is cut at `limit` with an ellipsis. Titles, messages, breadcrumbs, tag
 * values and stack data all come from end users' browsers and requests, so every one passes here.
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
  return flat.length <= limit ? flat : `${flat.slice(0, Math.max(0, limit - 1))}…`;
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
 * A timestamp as `YYYY-MM-DD HH:MMZ`. Anything that is not a date shows as `?`.
 *
 * @param value - An ISO timestamp from Sentry.
 * @returns The compact form.
 */
export function when(value: unknown): string {
  if (typeof value !== "string") return "?";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "?" : `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)}Z`;
}

/**
 * A count as text. Sentry sends event counts as strings.
 *
 * @param value - A number or numeric string.
 * @returns The number, or `?`.
 */
export function count(value: unknown): string {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? String(n) : "?";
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
  let cut = text.slice(0, keep);
  const lastBreak = cut.lastIndexOf("\n");
  if (lastBreak > keep / 2) cut = cut.slice(0, lastBreak);
  const marker = `… truncated (${String(text.length - cut.length)} more)`;
  return `${cut}\n${marker}${footer === "" ? "" : `\n${footer}`}`.slice(0, Math.max(max, 0));
}
