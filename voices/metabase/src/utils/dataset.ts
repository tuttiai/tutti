import type { ToolResult } from "@tuttiai/types";

import type { MetabaseContext } from "../context.js";
import { queryErrorText } from "./errors.js";
import { failure, formatTable, success } from "./format.js";
import { maskValue } from "./mask.js";
import type { Dataset } from "./schemas.js";

/** How one answer is shown: what it was, and the most rows to show. */
export interface DatasetView {
  /** What ran, for the header and any failure, such as `the query` or `question 7`. */
  readonly what: string;
  readonly maxRows: number;
}

/** The note naming masked columns, or nothing. */
function maskedNote(masked: readonly string[]): string {
  return masked.length === 0 ? "" : `; values masked in ${masked.join(", ")}`;
}

/**
 * A finished query as a compact table: at most `maxRows` rows, cells cut, masked columns
 * replaced, and a header saying how many rows there were and which columns were masked. A failed
 * query is an error carrying Metabase's reason.
 *
 * @param answer - What Metabase answered.
 * @param context - The voice's masking rule and key.
 * @param view - What ran and the row cap.
 * @returns The tool result.
 */
export function datasetResult(answer: Dataset, context: MetabaseContext, view: DatasetView): ToolResult {
  if (answer.status === "failed" || answer.data === undefined || answer.data === null) {
    return failure(`Metabase could not run ${view.what}: ${queryErrorText(answer.error, context.key)}. Fix it and try again; describe_table shows the columns.`);
  }
  const { cols, rows } = answer.data;
  const hidden = cols.map((col) => context.masker.masks(col));
  const masked = cols.filter((_, i) => hidden.at(i) === true).map((col) => col.name);
  const shown = rows.slice(0, view.maxRows).map((row) => row.map((value, i) => (hidden.at(i) === true ? maskValue(value) : value)));
  const more = rows.length > shown.length ? ` (more rows exist; showing the first ${String(shown.length)})` : "";
  const header = `${String(shown.length)} row${shown.length === 1 ? "" : "s"}${more}${maskedNote(masked)}`;
  return success(`${header}\n${formatTable(cols.map((col) => col.name), shown)}`);
}

/**
 * The row cap for one call: the model may ask for fewer than the voice allows, never more.
 *
 * @param asked - What the call asked for, if anything.
 * @param context - The voice's configured cap.
 * @returns The cap to apply.
 */
export function rowCap(asked: number | undefined, context: MetabaseContext): number {
  return asked === undefined ? context.maxRows : Math.min(asked, context.maxRows);
}
