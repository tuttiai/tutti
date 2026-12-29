import type { ToolResult } from "@tuttiai/types";

/** The longest cell shown; longer values are cut and marked. */
export const MAX_CELL_CHARS = 200;

/** The longest result a tool returns, matching the runtime's own cap on a tool result. */
export const MAX_RESULT_CHARS = 8_000;

/**
 * Shorten text, marking the cut.
 *
 * @param text - The text.
 * @param limit - The most characters to keep.
 * @returns The text, or its first characters and an ellipsis.
 */
export function truncate(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}

/**
 * One cell as table text: NULL for nothing, JSON for structures, newlines and pipes escaped so
 * a value cannot break the table's lines or columns, and cut at {@link MAX_CELL_CHARS}.
 *
 * @param value - The value.
 * @returns The cell.
 */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  let text: string;
  if (typeof value === "string") text = value;
  else if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") text = String(value);
  else text = JSON.stringify(value);
  return truncate(text.replace(/\r?\n|\r/g, "\\n").replace(/\|/g, "\\|"), MAX_CELL_CHARS);
}

/**
 * Rows as a compact text table: a header line, then one line per row, cells separated by ` | `.
 * No padding, because padding to the widest cell spends tokens on spaces.
 *
 * @param columns - The column names.
 * @param rows - The rows, each in column order.
 * @returns The table, or a line saying there were no rows.
 */
export function formatTable(columns: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const header = columns.map(formatCell).join(" | ");
  if (rows.length === 0) return `(no rows)\ncolumns: ${header}`;
  return [header, ...rows.map((row) => columns.map((_, i) => formatCell(row.at(i))).join(" | "))].join("\n");
}

/**
 * A successful result, cut at {@link MAX_RESULT_CHARS} with a note saying how to see less.
 * The runtime fences every tool result as untrusted once, as it does for the other voices, so
 * the voice does not wrap it again.
 *
 * @param text - The result.
 * @returns The tool result.
 */
export function success(text: string): ToolResult {
  if (text.length <= MAX_RESULT_CHARS) return { content: text };
  return { content: `${text.slice(0, MAX_RESULT_CHARS)}\n[cut at ${String(MAX_RESULT_CHARS)} characters: select fewer columns or rows]` };
}

/**
 * A failed result.
 *
 * @param message - The sentence, already scrubbed and carrying a fix hint.
 * @returns The tool result.
 */
export function failure(message: string): ToolResult {
  return { content: message, is_error: true };
}
