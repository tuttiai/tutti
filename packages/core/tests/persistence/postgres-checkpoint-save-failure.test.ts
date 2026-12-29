/**
 * A failed checkpoint save must be visible: the store logs it with the error
 * redacted, and still throws so the caller decides what a failure means.
 * Against a mocked `pg` pool; no database is started.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "../../src/logger.js";
import type { Checkpoint } from "../../src/checkpoint/types.js";

const KEY = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz";
const query = vi.fn();
const connect = vi.fn();

vi.mock("pg", () => ({
  default: {
    Pool: class {
      query = query;
      connect = connect;
      end = vi.fn(async () => undefined);
    },
  },
}));

const { PostgresCheckpointStore } = await import("../../src/checkpoint/postgres.js");

const cp: Checkpoint = {
  session_id: "s1",
  turn: 2,
  messages: [],
  tool_results: [],
  state: { next_turn: 3, prompt_tokens_used: 0, completion_tokens_used: 0 },
  saved_at: new Date("2026-12-06T12:00:00.000Z"),
};

afterEach(() => {
  vi.restoreAllMocks();
  query.mockReset();
  connect.mockReset();
});

describe("PostgresCheckpointStore.save", () => {
  it("logs a failed save with the key redacted and still rejects", async () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    query.mockResolvedValue({ rows: [] });
    connect.mockRejectedValue(new Error("auth failed for " + KEY));
    const store = new PostgresCheckpointStore({ connection_string: "postgres://test" });

    await expect(store.save(cp)).rejects.toThrow("auth failed");

    expect(error).toHaveBeenCalledTimes(1);
    const [fields] = error.mock.calls[0] ?? [];
    expect(fields).toMatchObject({ session: "s1", turn: 2 });
    expect(JSON.stringify(fields)).not.toContain(KEY);
    expect(JSON.stringify(fields)).toContain("[REDACTED]");
  });

  it("does not log when the save succeeds", async () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    query.mockResolvedValue({ rows: [] });
    connect.mockResolvedValue({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() });
    const store = new PostgresCheckpointStore({ connection_string: "postgres://test" });

    await store.save(cp);

    expect(error).not.toHaveBeenCalled();
  });
});
