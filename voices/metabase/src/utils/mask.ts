/** What a masked value is shown as. */
export const MASKED = "[masked]";

/** A result column, as far as masking needs it. */
export interface MaskableColumn {
  readonly name: string;
  readonly display_name?: string | null | undefined;
}

/** Decides which columns are masked, and masks their values. */
export interface Masker {
  /** Whether this column's values are hidden. */
  masks(column: MaskableColumn): boolean;
}

/**
 * A masker for a list of column-name fragments.
 *
 * A column is masked when its name or its display name contains any fragment, ignoring case, so
 * `email` masks `email`, `customer_email` and `Email address`. Matching by name is a guard
 * against personal data reaching the model by accident, not a boundary: SQL can rename a column
 * with `AS`, which is why the README asks for the key's Metabase group to be kept off tables that
 * hold personal data.
 *
 * @param fragments - The fragments, from `mask_columns`.
 * @returns The masker.
 *
 * @example
 * createMasker(["email"]).masks({ name: "customer_email" }); // true
 */
export function createMasker(fragments: readonly string[]): Masker {
  const lowered = fragments.map((fragment) => fragment.toLowerCase());
  const hits = (text: string | null | undefined): boolean => {
    const lower = (text ?? "").toLowerCase();
    return lower !== "" && lowered.some((fragment) => lower.includes(fragment));
  };
  return { masks: (column) => hits(column.name) || hits(column.display_name) };
}

/**
 * One value of a masked column. NULL and true or false are kept, because they say whether
 * something is set without saying what it is, which is what a configuration question needs.
 *
 * @param value - The value Metabase returned.
 * @returns The value itself when it is null or a boolean, otherwise {@link MASKED}.
 */
export function maskValue(value: unknown): unknown {
  return value === null || value === undefined || typeof value === "boolean" ? value : MASKED;
}
