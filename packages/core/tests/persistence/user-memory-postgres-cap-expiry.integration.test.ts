import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";

import { SecretsManager } from "../../src/secrets.js";
import { PostgresUserMemoryStore } from "../../src/memory/user/postgres-store.js";

/**
 * Integration test, needs Postgres. Enable with:
 *
 *   TUTTI_PG_URL=postgres://postgres:pw@127.0.0.1:55477/tutti_test npx vitest run tests/persistence
 *
 * An expired memory is invisible to every read, so it must not count against
 * `max_memories_per_user`. The store sweeps expired rows in the background, so
 * the test holds a row lock on the expired row to keep the sweep from
 * deleting it first: only the cap decides what is evicted.
 */

const PG_URL = SecretsManager.optional("TUTTI_PG_URL");
const suite = PG_URL ? describe : describe.skip;
const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const TABLE = "tutti_user_memories_cap_" + suffix;
const APP = "cap-test-" + suffix;

suite("PostgresUserMemoryStore cap with expired rows (integration)", () => {
  let admin: pg.Pool;
  let store: PostgresUserMemoryStore;

  beforeAll(() => {
    admin = new pg.Pool({ connectionString: PG_URL ?? "" });
    const url = new URL(PG_URL ?? "");
    url.searchParams.set("application_name", APP);
    store = new PostgresUserMemoryStore({
      connection_string: url.toString(),
      table: TABLE,
      max_memories_per_user: 2,
    });
  });

  afterAll(async () => {
    await store.close();
    await admin.query("DROP TABLE IF EXISTS " + TABLE);
    await admin.end();
  });

  it("evicts an expired memory before a live one", async () => {
    // The store must already exist, so its first bootstrap cannot run into the lock.
    await store.list("nobody");
    await admin.query(
      "INSERT INTO " + TABLE + " (id, user_id, content, source, importance, expires_at) " +
        "VALUES ('expired', 'u', 'expired', 'explicit', 3, NOW() - interval '1 hour')",
    );
    const lock = await admin.connect();
    try {
      await lock.query("BEGIN");
      await lock.query("SELECT 1 FROM " + TABLE + " WHERE id = 'expired' FOR UPDATE");

      await store.store("u", "live one", { importance: 1 });
      await store.store("u", "live two", { importance: 1 });
      // Wait for the sweep to block on the lock and no other query to be running.
      await vi.waitFor(async () => {
        const { rows } = await admin.query<{ blocked: number; running: number }>(
          "SELECT count(*) FILTER (WHERE wait_event_type = 'Lock')::int AS blocked, " +
            "count(*) FILTER (WHERE wait_event_type IS DISTINCT FROM 'Lock')::int AS running " +
            "FROM pg_stat_activity WHERE application_name = $1 AND state = 'active'",
          [APP],
        );
        expect(rows[0]?.blocked).toBeGreaterThanOrEqual(1);
        expect(rows[0]?.running).toBe(0);
      });

      const { rows } = await admin.query<{ content: string }>(
        "SELECT content FROM " + TABLE + " WHERE user_id = 'u' AND content LIKE 'live%' ORDER BY content",
      );
      expect(rows.map((r) => r.content)).toEqual(["live one", "live two"]);
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
    }
  });
});
