/**
 * Redis documents that SCAN may return the same key more than once during a
 * scan. `list` must still hand back each checkpoint once. Against a mocked
 * ioredis client; no Redis is started.
 */

import { describe, expect, it, vi } from "vitest";

import type { Checkpoint } from "../../src/checkpoint/types.js";

function checkpoint(turn: number): Checkpoint {
  return {
    session_id: "s1",
    turn,
    messages: [],
    tool_results: [],
    state: { next_turn: turn + 1, prompt_tokens_used: 0, completion_tokens_used: 0 },
    saved_at: new Date("2026-12-06T12:00:00.000Z"),
  };
}

const values = new Map<string, string>([
  ["tutti:checkpoint:s1:1", JSON.stringify(checkpoint(1))],
  ["tutti:checkpoint:s1:2", JSON.stringify(checkpoint(2))],
  ["tutti:checkpoint:s1:latest", "2"],
]);

vi.mock("ioredis", () => ({
  default: class {
    on = vi.fn();
    scanStream = vi.fn(() =>
      // Two pages that both carry turn 1, as a real SCAN may.
      (async function* () {
        yield ["tutti:checkpoint:s1:1", "tutti:checkpoint:s1:latest"];
        yield ["tutti:checkpoint:s1:1", "tutti:checkpoint:s1:2"];
      })(),
    );
    mget = vi.fn((...keys: string[]) => Promise.resolve(keys.map((k) => values.get(k) ?? null)));
  },
}));

const { RedisCheckpointStore } = await import("../../src/checkpoint/redis.js");

describe("RedisCheckpointStore.list", () => {
  it("returns each checkpoint once when SCAN repeats a key", async () => {
    const store = new RedisCheckpointStore({ url: "redis://localhost:6379" });

    const turns = (await store.list("s1")).map((c) => c.turn);

    expect(turns).toEqual([1, 2]);
  });
});
