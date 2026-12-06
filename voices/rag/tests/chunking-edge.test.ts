import { describe, expect, it } from "vitest";

import { chunkText } from "../src/chunking.js";
import { ChunkStrategy } from "../src/types.js";

const WORDS = Array.from({ length: 30 }, (_, i) => "w" + i).join(" ");

describe("chunkText edge cases", () => {
  it("keeps every word when overlap_ratio is NaN", () => {
    const chunks = chunkText(WORDS, { strategy: ChunkStrategy.Fixed, chunk_size: 10, overlap_ratio: Number.NaN });
    const seen = new Set(chunks.flatMap((c) => c.split(" ")));
    expect(seen.size).toBe(30);
  });

  it("still produces chunks when chunk_size is NaN", () => {
    const chunks = chunkText(WORDS, { strategy: ChunkStrategy.Fixed, chunk_size: Number.NaN });
    expect(chunks.length).toBeGreaterThan(0);
  });

  it("covers the whole text for sizes with and without a remainder", () => {
    for (const size of [1, 7, 10, 30, 31, 100]) {
      const chunks = chunkText(WORDS, { chunk_size: size, overlap_ratio: 0 });
      expect(chunks.join(" ").split(" ")).toHaveLength(30);
    }
  });

  it("returns nothing for empty and whitespace-only text", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText(" \n\t  ")).toEqual([]);
  });

  it("never splits a multi-byte character", () => {
    const text = "日本語 😀😀😀 émoji ".repeat(20);
    for (const chunk of chunkText(text, { chunk_size: 3, overlap_ratio: 0.5 })) {
      expect(chunk).not.toContain("�");
      expect(Buffer.from(chunk, "utf-8").toString("utf-8")).toBe(chunk);
    }
  });

  it("clamps an overlap larger than the chunk size so the window always advances", () => {
    const chunks = chunkText(WORDS, { chunk_size: 5, overlap_ratio: 5 });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.length).toBeLessThan(60);
  });
});
