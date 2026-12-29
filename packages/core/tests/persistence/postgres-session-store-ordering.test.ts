/**
 * {@link PostgresSessionStore} writes are fire-and-forget, but a pool runs
 * queries on separate connections, so nothing makes them land in the order
 * they were issued. The fake pool below holds every query open until the test
 * releases it, newest first, and applies its effect to a fake table at that
 * moment, the way a database applies a statement when it commits.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

interface Pending {
  sql: string;
  params: unknown[];
  release: () => void;
}

const pending: Pending[] = [];
const table = new Map<string, { messages: string }>();

function apply(sql: string, params: unknown[]): void {
  if (sql.includes("INSERT INTO tutti_sessions")) {
    table.set(String(params[0]), { messages: String(params[2]) });
  } else if (sql.includes("UPDATE tutti_sessions")) {
    const row = table.get(String(params[1]));
    if (row) row.messages = String(params[0]);
  }
}

const query = vi.fn((sql: string, params: unknown[] = []): Promise<{ rows: unknown[] }> => {
  return new Promise((resolve) => {
    pending.push({
      sql,
      params,
      release: () => {
        apply(sql, params);
        resolve({ rows: [] });
      },
    });
  });
});

vi.mock("pg", () => ({
  default: {
    Pool: class {
      query = query;
      end = vi.fn(async () => undefined);
    },
  },
}));

const { PostgresSessionStore } = await import("../../src/memory/postgres.js");

/** Release every query, newest first, letting follow-up queries queue between releases. */
async function drainNewestFirst(): Promise<void> {
  for (let guard = 0; guard < 50; guard++) {
    for (let tick = 0; tick < 10; tick++) await Promise.resolve();
    const next = pending.pop();
    if (!next) return;
    next.release();
  }
}

beforeEach(() => {
  pending.length = 0;
  table.clear();
  query.mockClear();
});

describe("PostgresSessionStore write ordering", () => {
  it("does not lose an update issued while the insert is still in flight", async () => {
    const store = new PostgresSessionStore("postgres://test");
    const session = store.create("agent");
    const messages = [{ role: "user" as const, content: "hello" }];

    store.update(session.id, messages);
    await drainNewestFirst();

    expect(table.get(session.id)?.messages).toBe(JSON.stringify(messages));
  });

  it("leaves the newest messages in the table when two updates race", async () => {
    const store = new PostgresSessionStore("postgres://test");
    const session = store.create("agent");
    const first = [{ role: "user" as const, content: "one" }];
    const second = [...first, { role: "assistant" as const, content: "two" }];

    store.update(session.id, first);
    store.update(session.id, second);
    await drainNewestFirst();

    expect(table.get(session.id)?.messages).toBe(JSON.stringify(second));
  });

  it("does not hold one session's write behind another's", async () => {
    const store = new PostgresSessionStore("postgres://test");
    store.create("agent");
    store.create("agent");

    expect(query).toHaveBeenCalledTimes(2);
  });
});
