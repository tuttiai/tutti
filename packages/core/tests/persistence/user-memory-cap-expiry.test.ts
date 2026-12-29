/**
 * The per-user cap exists to bound live memories. A memory past its
 * `expires_at` is already invisible to every read, so it must not count
 * against the cap or cause a live memory to be evicted in its place.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryUserMemoryStore } from "../../src/memory/user/memory-store.js";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-06T12:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("MemoryUserMemoryStore cap", () => {
  it("evicts an expired memory before a live one", async () => {
    const store = new MemoryUserMemoryStore({ max_memories_per_user: 2 });
    await store.store("u", "expires soon", {
      importance: 3,
      expires_at: new Date("2026-12-06T12:00:01.000Z"),
    });
    vi.setSystemTime(new Date("2026-12-06T12:00:10.000Z"));

    await store.store("u", "live one", { importance: 1 });
    vi.setSystemTime(new Date("2026-12-06T12:00:11.000Z"));
    await store.store("u", "live two", { importance: 1 });

    const kept = (await store.list("u")).map((m) => m.content).sort();
    expect(kept).toEqual(["live one", "live two"]);
  });
});
