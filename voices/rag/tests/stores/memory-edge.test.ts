import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVectorStore } from "../../src/stores/memory.js";
import type { EmbeddedChunk } from "../../src/stores/types.js";

function chunk(id: string, vector: number[], source = "s"): EmbeddedChunk {
  return { chunk_id: id, source_id: source, chunk_index: 0, text: id, vector };
}

describe("MemoryVectorStore edge cases", () => {
  let store: MemoryVectorStore;
  beforeEach(() => {
    store = new MemoryVectorStore();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns a score of 0, never NaN, for a chunk whose vector contains NaN", async () => {
    await store.upsert([chunk("bad", [Number.NaN, 0]), chunk("good", [1, 0])]);
    const hits = await store.search([1, 0], 5);
    expect(hits.every((h) => Number.isFinite(h.score))).toBe(true);
    expect(hits[0]?.chunk_id).toBe("good");
  });

  it("scores a zero query vector as 0 for every chunk", async () => {
    await store.upsert([chunk("a", [1, 0]), chunk("b", [0, 1])]);
    const hits = await store.search([0, 0], 5);
    expect(hits.map((h) => h.score)).toEqual([0, 0]);
  });

  it("returns every chunk when k exceeds the corpus and nothing when k is 0", async () => {
    await store.upsert([chunk("a", [1, 0]), chunk("b", [0, 1])]);
    expect(await store.search([1, 0], 50)).toHaveLength(2);
    expect(await store.search([1, 0], 0)).toEqual([]);
  });

  it("keeps insertion order for equal scores", async () => {
    await store.upsert([chunk("a", [1, 0]), chunk("b", [1, 0]), chunk("c", [1, 0])]);
    const hits = await store.search([1, 0], 3);
    expect(hits.map((h) => h.chunk_id)).toEqual(["a", "b", "c"]);
  });

  it("stores nothing from a batch that is rejected for a dimension mismatch", async () => {
    await store.upsert([chunk("seed", [1, 0])]);
    await expect(store.upsert([chunk("ok", [0, 1]), chunk("bad", [1, 0, 0])])).rejects.toThrow(/dimension/);
    const hits = await store.search([0, 1], 10);
    expect(hits.map((h) => h.chunk_id)).toEqual(["seed"]);
  });

  it("reports the time a source was ingested, not the time of the list call", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await store.upsert([chunk("a", [1, 0])]);
    vi.setSystemTime(new Date("2026-01-02T00:00:00Z"));
    const [record] = await store.list();
    expect(record?.ingested_at).toBe("2026-01-01T00:00:00.000Z");
  });

  it("removes every chunk of a deleted source and leaves others", async () => {
    await store.upsert([chunk("a", [1, 0], "x"), chunk("b", [0, 1], "y")]);
    await store.delete("x");
    expect((await store.list()).map((s) => s.source_id)).toEqual(["y"]);
    expect(await store.search([1, 0], 5)).toHaveLength(1);
  });
});
