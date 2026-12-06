import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OpenAIEmbeddingProvider } from "../src/embeddings/index.js";
import { createIngestDocumentTool } from "../src/tools/ingest-document.js";
import { createSearchKnowledgeTool } from "../src/tools/search-knowledge.js";
import { makeContext, toolCtx } from "./mocks/context.js";

const toolCtx = { session_id: "s", agent_name: "a" } as never;
const KEY = "vk-9f8e7d6c5b4a39281706deadbeef";

describe("secrets in errors", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "rag-redact-"));
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  it("an embedding provider error that echoes the configured key does not carry it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Incorrect API key provided: " + KEY, { status: 401 })),
    );
    const provider = new OpenAIEmbeddingProvider({ provider: "openai", api_key: KEY });
    const err = await provider.embed(["x"]).catch((e: unknown) => e);
    expect(String(err instanceof Error ? err.message : err)).not.toContain(KEY);
  });

  it("ingest_document redacts a key from an embedding failure", async () => {
    const ctx = makeContext();
    ctx.embeddings.failWith = new Error("401 for sk-" + "a1b2c3d4e5f6a1b2c3d4e5f6");
    const file = join(dir, "doc.txt");
    await writeFile(file, "hello world");
    const result = await createIngestDocumentTool(ctx).execute({ source: file }, toolCtx);
    expect(result.is_error).toBe(true);
    expect(result.content).not.toContain("a1b2c3d4e5f6");
  });

  it("search_knowledge redacts a key from a failure", async () => {
    const ctx = makeContext();
    ctx.embeddings.failWith = new Error("Bearer abcdefghijklmnopqrstuvwxyz0123456789");
    const result = await createSearchKnowledgeTool(ctx).execute({ query: "q" }, toolCtx);
    expect(result.is_error).toBe(true);
    expect(result.content).not.toContain("abcdefghijklmnopqrstuvwxyz");
  });

  it("ingest_document does not echo credentials embedded in a URL", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 500 })));
    const result = await createIngestDocumentTool(makeContext()).execute(
      { source: "https://user:hunter2pass@public.example/doc.txt" },
      toolCtx,
    );
    expect(result.is_error).toBe(true);
    expect(result.content).not.toContain("hunter2pass");
  });

  it("does not store URL credentials as the source shown by search results", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("hello world", { status: 200 })));
    const ctx = makeContext();
    const ingested = await createIngestDocumentTool(ctx).execute(
      { source: "https://user:hunter2pass@public.example/doc.txt" },
      toolCtx,
    );
    expect(ingested.is_error).toBeUndefined();
    const found = await createSearchKnowledgeTool(ctx).execute({ query: "hello" }, toolCtx);
    expect(ingested.content + found.content).not.toContain("hunter2pass");
  });
});
