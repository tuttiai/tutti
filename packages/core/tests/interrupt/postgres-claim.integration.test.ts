import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";

import { PostgresInterruptStore } from "../../src/interrupt/postgres-store.js";
import { SecretsManager } from "../../src/secrets.js";
import { runToolWithTwoResumers } from "./concurrent-resumers.js";

/**
 * Integration tests for the resume claim: run with
 * `TUTTI_PG_URL=postgres://postgres:postgres@localhost:5432/tutti_test npm test`.
 * Skipped without it, like the rest of the Postgres suite.
 */

const PG_URL = SecretsManager.optional("TUTTI_PG_URL");
const suite = PG_URL ? describe : describe.skip;
const TABLE = "tutti_interrupts_claim_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const input = { session_id: "s-claim", tool_name: "danger_tool", tool_args: { path: "a" } };

suite("PostgresInterruptStore.claimResume (integration)", () => {
  let store: PostgresInterruptStore;
  let second: PostgresInterruptStore;

  beforeAll(() => {
    store = new PostgresInterruptStore({ connection_string: PG_URL ?? "", table: TABLE });
    second = new PostgresInterruptStore({ connection_string: PG_URL ?? "", table: TABLE });
  });

  afterAll(async () => {
    const admin = new pg.Pool({ connectionString: PG_URL ?? "" });
    try {
      await admin.query("DROP TABLE IF EXISTS " + TABLE);
    } finally {
      await admin.end();
      await store.close();
      await second.close();
    }
  });

  it("lets exactly one of many concurrent claimants win, across two pools", async () => {
    const r = await store.create(input);
    await store.resolve(r.interrupt_id, "approved");

    const wins = await Promise.all(
      Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? store : second).claimResume(r.interrupt_id)),
    );

    expect(wins.filter(Boolean)).toHaveLength(1);
  });

  it("refuses a claim on a pending request and on an unknown id", async () => {
    const r = await store.create(input);

    expect(await store.claimResume(r.interrupt_id)).toBe(false);
    expect(await store.claimResume("no-such-id")).toBe(false);
  });

  it("adds the claim column to a table created before it existed", async () => {
    const legacy = TABLE + "_old";
    const admin = new pg.Pool({ connectionString: PG_URL ?? "" });
    try {
      await admin.query(
        "CREATE TABLE " + legacy + " (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, tool_name TEXT NOT NULL, " +
          "tool_args JSONB NOT NULL, status TEXT NOT NULL DEFAULT 'pending', requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), " +
          "resolved_at TIMESTAMPTZ, resolved_by TEXT, denial_reason TEXT)",
      );
      const old = new PostgresInterruptStore({ connection_string: PG_URL ?? "", table: legacy });
      try {
        const r = await old.create(input);
        await old.resolve(r.interrupt_id, "approved");
        expect(await old.claimResume(r.interrupt_id)).toBe(true);
      } finally {
        await old.close();
      }
    } finally {
      await admin.query("DROP TABLE IF EXISTS " + legacy);
      await admin.end();
    }
  });

  it("runs the tool once when two runtimes are told the approval at once", async () => {
    expect(await runToolWithTwoResumers(store)).toBe(1);
  });
});
