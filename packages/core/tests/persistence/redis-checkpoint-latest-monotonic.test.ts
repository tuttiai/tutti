/**
 * The `latest` pointer must never move to a lower turn, however two saves
 * interleave. Against a fake ioredis client that models SET and the
 * compare-and-set script's documented contract; no Redis is started. The
 * script itself is exercised against a real Redis in
 * tests/checkpoint/redis-checkpoint-store.integration.test.ts.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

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

const kv = new Map<string, string>();
/** Holds each write back until released, so a test can pick the landing order. */
const gates: Array<() => void> = [];

vi.mock("ioredis", () => ({
  default: class {
    on = vi.fn();
    get = vi.fn((key: string) => Promise.resolve(kv.get(key) ?? null));

    // The pre-fix shape: both keys written unconditionally.
    pipeline = vi.fn(() => {
      const ops: Array<() => void> = [];
      const p = {
        set: (key: string, value: string) => {
          ops.push(() => kv.set(key, value));
          return p;
        },
        exec: () =>
          new Promise((resolve) => {
            gates.push(() => {
              for (const op of ops) op();
              resolve(ops.map(() => [null, "OK"]));
            });
          }),
      };
      return p;
    });

    // The fixed shape: a script that sets the turn key and advances `latest` only forwards.
    eval = vi.fn(
      (_script: string, _n: number, turnKey: string, latestKey: string, json: string, turn: string) =>
        new Promise((resolve) => {
          gates.push(() => {
            kv.set(turnKey, json);
            const current = Number(kv.get(latestKey));
            if (!kv.has(latestKey) || Number.isNaN(current) || current <= Number(turn)) {
              kv.set(latestKey, turn);
            }
            resolve(1);
          });
        }),
    );
  },
}));

const { RedisCheckpointStore } = await import("../../src/checkpoint/redis.js");

beforeEach(() => {
  kv.clear();
  gates.length = 0;
});

describe("RedisCheckpointStore.save", () => {
  it("keeps latest on the higher turn when the older save lands last", async () => {
    const store = new RedisCheckpointStore({ url: "redis://localhost:6379" });

    const newer = store.save(checkpoint(5));
    const older = store.save(checkpoint(3));
    // The racing saves land newest-first, then oldest.
    gates[0]?.();
    await newer;
    gates[1]?.();
    await older;

    expect((await store.loadLatest("s1"))?.turn).toBe(5);
    expect((await store.load("s1", 3))?.turn).toBe(3);
  });

  it("advances latest when the newer save lands last", async () => {
    const store = new RedisCheckpointStore({ url: "redis://localhost:6379" });

    const older = store.save(checkpoint(3));
    gates[0]?.();
    await older;
    const newer = store.save(checkpoint(5));
    gates[1]?.();
    await newer;

    expect((await store.loadLatest("s1"))?.turn).toBe(5);
  });
});
