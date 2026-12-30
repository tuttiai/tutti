import { clean } from "./text.js";

/** The most characters of one cell. */
const CELL_LIMIT = 200;

/** A cell as text: null shows as `null`, text as itself, a nested value or an array as compact JSON. */
function cell(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string") return clean(value, CELL_LIMIT);
  return clean(JSON.stringify(value) ?? "", CELL_LIMIT);
}

/** The pieces of a query answer {@link renderTable} needs. */
export interface TableInput {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly { readonly v?: unknown }[])[];
  readonly maxRows: number;
}

/**
 * A query's rows as lines: a header, then one line per row, at most `maxRows` of them.
 *
 * @param input - The column names, the rows and the row cap.
 * @returns The lines, and how many rows they show.
 */
export function renderTable(input: TableInput): { readonly lines: string[]; readonly shown: number } {
  const rows = input.rows.slice(0, input.maxRows);
  const header = input.columns.map((name) => clean(name, 60)).join(" | ");
  const body = rows.map((row) => row.map((entry) => cell(entry.v)).join(" | "));
  return { lines: [header, ...body], shown: rows.length };
}
