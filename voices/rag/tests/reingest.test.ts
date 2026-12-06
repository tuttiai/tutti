import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createIngestDocumentTool } from "../src/tools/ingest-document.js";
import { createSearchKnowledgeTool } from "../src/tools/search-knowledge.js";
import { ChunkStrategy } from "../src/types.js";
import { makeContext, toolCtx } from "./mocks/context.js";

describe("re-ingesting a source", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "rag-reingest-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("replaces the old chunks instead of leaving the tail of a longer version behind", async () => {
    const ctx = makeContext();
    const ingest = createIngestDocumentTool(ctx);
    const file = join(dir, "doc.txt");

    await writeFile(file, "alpha one\n\nbeta two\n\ngamma three\n\ndelta four");
    await ingest.execute({ source: file, source_id: "doc", strategy: ChunkStrategy.Paragraph }, toolCtx);
    expect((await ctx.store.list())[0]?.chunk_count).toBe(4);

    await writeFile(file, "alpha one");
    await ingest.execute({ source: file, source_id: "doc", strategy: ChunkStrategy.Paragraph }, toolCtx);

    expect((await ctx.store.list())[0]?.chunk_count).toBe(1);
    const hits = await ctx.store.search([1, 0, 0, 0], 10);
    expect(hits.map((h) => h.chunk_id)).toEqual(["doc:0"]);
  });

  it("drops the stale chunks from the keyword index too", async () => {
    const ctx = makeContext();
    const ingest = createIngestDocumentTool(ctx);
    const file = join(dir, "doc.txt");

    await writeFile(file, "alpha one\n\nbeta zebra\n\ngamma three\n\ndelta four");
    await ingest.execute({ source: file, source_id: "doc", strategy: ChunkStrategy.Paragraph }, toolCtx);
    await writeFile(file, "alpha one");
    await ingest.execute({ source: file, source_id: "doc", strategy: ChunkStrategy.Paragraph }, toolCtx);

    expect(ctx.engine.removeSource("doc")).toBe(1);
  });
});

describe("hybrid search", () => {
  it("never returns a keyword-only hit with empty content", async () => {
    const ctx = makeContext();
    const ingest = createIngestDocumentTool(ctx);
    const dir = await mkdtemp(join(tmpdir(), "rag-hybrid-"));
    try {
      const file = join(dir, "doc.txt");
      await writeFile(
        file,
        "apples are red\n\nbananas are yellow\n\ncherries are red\n\ndates are brown\n\nzebra crossing ahead",
      );
      await ingest.execute({ source: file, source_id: "doc", strategy: ChunkStrategy.Paragraph }, toolCtx);

      const search = createSearchKnowledgeTool(ctx);
      const result = await search.execute({ query: "xylophone zebra", top_k: 2, hybrid: true }, toolCtx);
      const hits = JSON.parse(result.content) as { text: string }[];
      expect(hits.length).toBeGreaterThan(0);
      for (const h of hits) expect(h.text).not.toBe("");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
