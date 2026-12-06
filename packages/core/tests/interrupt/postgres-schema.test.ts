/**
 * {@link PostgresInterruptStore} schema setup for a role that does not own the
 * table, against a mocked `pg` pool: no database is started.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.fn();

vi.mock("pg", () => ({
  default: {
    Pool: class {
      query = query;
      end = vi.fn(async () => undefined);
    },
  },
}));

const { PostgresInterruptStore } = await import("../../src/interrupt/postgres-store.js");

const COLUMN_SQL = "information_schema.columns";
const INDEX_SQL = "pg_indexes";
const ROW = {
  id: "i1",
  session_id: "s1",
  tool_name: "danger_tool",
  tool_args: {},
  status: "pending",
  requested_at: new Date(0),
  resolved_at: null,
  resolved_by: null,
  denial_reason: null,
};
const FAKE_KEY = "sk-ant-" + "a".repeat(30);

/** A Postgres error for DDL run by a role that does not own the table. */
function notOwner(message = "must be owner of table tutti_interrupts"): Error {
  return Object.assign(new Error(message), { code: "42501" });
}

/** Route queries: the catalogue answers `has`, DDL by a non-owner fails. */
function database(has: { column: boolean; index: boolean }, ownsTable: boolean): void {
  query.mockImplementation((sql: string) => {
    if (sql.includes(COLUMN_SQL)) return Promise.resolve({ rows: has.column ? [{ "?column?": 1 }] : [] });
    if (sql.includes(INDEX_SQL)) return Promise.resolve({ rows: has.index ? [{ "?column?": 1 }] : [] });
    if (!ownsTable && (sql.startsWith("ALTER TABLE") || sql.startsWith("CREATE INDEX"))) return Promise.reject(notOwner());
    if (sql.startsWith("INSERT")) return Promise.resolve({ rows: [ROW] });
    return Promise.resolve({ rows: [] });
  });
}

function ran(prefix: string): string[] {
  return query.mock.calls.map((c) => String(c[0])).filter((sql) => sql.startsWith(prefix));
}

const input = { session_id: "s1", tool_name: "danger_tool", tool_args: {} };

beforeEach(() => {
  query.mockReset();
});

describe("PostgresInterruptStore schema setup", () => {
  it("starts for a role that does not own a table that already has the column and index", async () => {
    database({ column: true, index: true }, false);

    await expect(new PostgresInterruptStore({ connection_string: "postgres://test" }).create(input)).resolves.toMatchObject({
      status: "pending",
    });
    expect(ran("ALTER TABLE")).toHaveLength(0);
    expect(ran("CREATE INDEX")).toHaveLength(0);
  });

  it("adds the column and the index when a table lacks them and the role may", async () => {
    database({ column: false, index: false }, true);

    await new PostgresInterruptStore({ connection_string: "postgres://test" }).create(input);

    expect(ran("ALTER TABLE")).toEqual(["ALTER TABLE tutti_interrupts ADD COLUMN IF NOT EXISTS resume_claimed_at TIMESTAMPTZ"]);
    expect(ran("CREATE INDEX")).toHaveLength(1);
  });

  it("names the column and the migration to run as the owner when the role cannot add it", async () => {
    database({ column: false, index: true }, false);
    const store = new PostgresInterruptStore({ connection_string: "postgres://test", table: "my_interrupts" });

    const failure = await store.create(input).then(
      () => undefined,
      (err: unknown) => (err instanceof Error ? err.message : String(err)),
    );

    expect(failure).toContain("resume_claimed_at");
    expect(failure).toContain("ALTER TABLE my_interrupts ADD COLUMN IF NOT EXISTS resume_claimed_at TIMESTAMPTZ;");
    expect(failure).toContain("owner");
  });

  it("redacts a secret that a database error carries", async () => {
    query.mockImplementation((sql: string) => {
      if (sql.includes(COLUMN_SQL)) return Promise.resolve({ rows: [] });
      if (sql.startsWith("ALTER TABLE")) return Promise.reject(new Error("connection lost, key " + FAKE_KEY));
      return Promise.resolve({ rows: [] });
    });

    const failure = await new PostgresInterruptStore({ connection_string: "postgres://test" }).create(input).then(
      () => "",
      (err: unknown) => (err instanceof Error ? err.message : String(err)),
    );

    expect(failure).toContain("connection lost");
    expect(failure).not.toContain(FAKE_KEY);
  });

  it("reports an index the role cannot create with the migration to run", async () => {
    database({ column: true, index: false }, false);

    const failure = await new PostgresInterruptStore({ connection_string: "postgres://test" }).create(input).then(
      () => "",
      (err: unknown) => (err instanceof Error ? err.message : String(err)),
    );

    expect(failure).toContain("CREATE INDEX IF NOT EXISTS idx_tutti_interrupts_pending");
  });
});
