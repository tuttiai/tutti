import type { ToolContext } from "@tuttiai/types";

import type { EmbeddingProvider } from "../../src/embeddings/types.js";
import { SearchEngine } from "../../src/search.js";
import { MemoryVectorStore } from "../../src/stores/memory.js";
import type { RagContext } from "../../src/tool-context.js";

/** Embedder that maps each text to a deterministic unit vector keyed on its first letter. */
export class FakeEmbeddings implements EmbeddingProvider {
  public readonly name = "fake";
  public readonly dimensions = 4;
  public failWith: Error | undefined;

  embed(texts: string[]): Promise<number[][]> {
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve(
      texts.map((t) => {
        const slot = t.toLowerCase().charCodeAt(0) % 4;
        return [0, 1, 2, 3].map((i) => (i === slot ? 1 : 0));
      }),
    );
  }
}

/** A RagContext over the in-memory store and a fake embedder. */
export function makeContext(): RagContext & { embeddings: FakeEmbeddings } {
  const embeddings = new FakeEmbeddings();
  const store = new MemoryVectorStore();
  const engine = new SearchEngine({ embeddings, store });
  return { config: { collection: "test" }, embeddings, store, engine };
}

/** The minimal context a RAG tool reads: it uses none of the optional helpers. */
export const toolCtx: ToolContext = { session_id: "s", agent_name: "a" };
