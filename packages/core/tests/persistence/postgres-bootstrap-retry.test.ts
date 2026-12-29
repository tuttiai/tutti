/**
 * A store installs its schema on first use. If that first attempt fails (the
 * database was still starting, a network blip), the failure must not be
 * remembered: the next call has to try again, as the checkpoint, schedule and
 * user-model stores already do. Against a mocked `pg` pool; no database is started.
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

const { PostgresUserMemoryStore } = await import("../../src/memory/user/postgres-store.js");
const { PostgresInterruptStore } = await import("../../src/interrupt/postgres-store.js");

beforeEach(() => {
  query.mockReset();
  // The first statement of the first attempt fails; everything after succeeds.
  query.mockRejectedValueOnce(new Error("connection refused"));
  query.mockResolvedValue({ rows: [] });
});

describe("Postgres schema bootstrap retry", () => {
  it("PostgresUserMemoryStore recovers after a failed first bootstrap", async () => {
    const store = new PostgresUserMemoryStore({ connection_string: "postgres://test" });

    await expect(store.list("user")).rejects.toThrow("connection refused");

    await expect(store.list("user")).resolves.toEqual([]);
  });

  it("PostgresInterruptStore recovers after a failed first bootstrap", async () => {
    const store = new PostgresInterruptStore({ connection_string: "postgres://test" });

    await expect(store.get("missing")).rejects.toThrow("connection refused");

    await expect(store.get("missing")).resolves.toBeNull();
  });
});
