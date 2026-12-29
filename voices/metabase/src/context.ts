import type { MetabaseClient } from "./client.js";
import type { Masker } from "./utils/mask.js";

/** Which Metabase databases the voice may touch. */
export interface DatabaseScope {
  /** Whether a database may be read. An unknown database is refused when a list is set. */
  allows(id: number | null | undefined): boolean;
  /** The sentence for a database outside the list. */
  refusal(id: number | null | undefined): string;
}

/** What every tool shares: the client, the database list, the masking rule and the row cap. */
export interface MetabaseContext {
  readonly client: MetabaseClient;
  readonly scope: DatabaseScope;
  readonly masker: Masker;
  readonly maxRows: number;
  /** The configured key, to scrub from the messages Metabase sends back. */
  readonly key: string;
}

/**
 * The scope for an optional list of database ids.
 *
 * @param databases - The `databases` option. Undefined means every database the key's group can see.
 * @returns The scope.
 *
 * @example
 * createScope([2]).allows(3); // false
 */
export function createScope(databases: readonly number[] | undefined): DatabaseScope {
  if (databases === undefined) {
    return { allows: () => true, refusal: () => "" };
  }
  const allowed = new Set(databases);
  const list = databases.join(", ");
  return {
    allows: (id) => typeof id === "number" && allowed.has(id),
    refusal: (id) =>
      `This voice is limited to Metabase database${databases.length === 1 ? "" : "s"} ${list}, so ${typeof id === "number" ? `database ${String(id)}` : "an item with no database"} is refused. Use list_databases to see the ones it may read.`,
  };
}
