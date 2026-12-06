import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MessageDedupe } from "../src/message-dedupe.js";

describe("MessageDedupe", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("recognises a key inside the TTL and forgets it after", () => {
    const dedupe = new MessageDedupe({ ttlMs: 1000 });
    dedupe.add("a");
    expect(dedupe.has("a")).toBe(true);
    vi.advanceTimersByTime(999);
    expect(dedupe.has("a")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(dedupe.has("a")).toBe(false);
  });

  it("evicts the oldest keys once maxEntries is exceeded", () => {
    const dedupe = new MessageDedupe({ maxEntries: 2 });
    dedupe.add("a");
    dedupe.add("b");
    dedupe.add("c");
    expect(dedupe.size).toBe(2);
    expect(dedupe.has("a")).toBe(false);
    expect(dedupe.has("b")).toBe(true);
    expect(dedupe.has("c")).toBe(true);
  });

  it("drops expired entries when a new key is added", () => {
    const dedupe = new MessageDedupe({ ttlMs: 1000 });
    dedupe.add("a");
    vi.advanceTimersByTime(2000);
    dedupe.add("b");
    expect(dedupe.size).toBe(1);
  });

  it("remembers nothing when disabled", () => {
    const dedupe = new MessageDedupe({ disabled: true });
    dedupe.add("a");
    expect(dedupe.has("a")).toBe(false);
    expect(dedupe.size).toBe(0);
  });

  it("falls back to defaults for non-positive settings", () => {
    const dedupe = new MessageDedupe({ ttlMs: 0, maxEntries: -1 });
    dedupe.add("a");
    expect(dedupe.has("a")).toBe(true);
  });
});
