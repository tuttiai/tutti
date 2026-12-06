import { SecretsManager } from "../secrets.js";

/** The one thing the schema helpers need from a `pg` pool. */
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

/** Postgres `insufficient_privilege`: what a role that does not own the table gets from DDL. */
const INSUFFICIENT_PRIVILEGE = "42501";

/** The column added after the first release, which an existing table gains on first use. */
export const RESUME_COLUMN = "resume_claimed_at";

/**
 * Add the `resume_claimed_at` column to an existing table, only when it is missing.
 *
 * `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` needs table ownership even when
 * the column is already there, which a runtime role that can only read and
 * write the table does not have. So the catalogue is read first and the
 * `ALTER` runs only for a table that really lacks the column.
 *
 * @param db - The pool.
 * @param table - A validated table name.
 * @throws {Error} When the column is missing and the role may not add it; the message names the column and the one-line migration for the table's owner, and is redacted.
 */
export async function ensureResumeColumn(db: Queryable, table: string): Promise<void> {
  const found = await db.query(
    "SELECT 1 FROM information_schema.columns " +
      "WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2",
    [table.toLowerCase(), RESUME_COLUMN],
  );
  if (found.rows.length > 0) return;
  const migration = "ALTER TABLE " + table + " ADD COLUMN IF NOT EXISTS " + RESUME_COLUMN + " TIMESTAMPTZ";
  try {
    await db.query(migration);
  } catch (err) {
    throw schemaError(err, table, migration);
  }
}

/**
 * Create the partial index on the pending set, only when it is missing, for the
 * same ownership reason as {@link ensureResumeColumn}.
 *
 * @param db - The pool.
 * @param table - A validated table name.
 * @throws {Error} When the index is missing and the role may not create it, as above.
 */
export async function ensurePendingIndex(db: Queryable, table: string): Promise<void> {
  const name = "idx_" + table + "_pending";
  const found = await db.query(
    "SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = $1",
    [name.toLowerCase()],
  );
  if (found.rows.length > 0) return;
  const migration =
    "CREATE INDEX IF NOT EXISTS " + name + " ON " + table + "(session_id, requested_at) WHERE status = 'pending'";
  try {
    await db.query(migration);
  } catch (err) {
    throw schemaError(err, table, migration);
  }
}

function schemaError(err: unknown, table: string, migration: string): Error {
  const message = err instanceof Error ? err.message : String(err);
  if (hasCode(err, INSUFFICIENT_PRIVILEGE)) {
    return new Error(
      SecretsManager.redact(
        "PostgresInterruptStore: the table '" + table + "' needs the '" + RESUME_COLUMN +
          "' column or its pending index, and this database role does not own the table so it cannot add them. " +
          "Fix: run this once as the table's owner, then restart: " + migration + ";",
      ),
    );
  }
  return new Error(SecretsManager.redact(message));
}

function hasCode(err: unknown, code: string): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === code;
}
