import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OpenAIEmbeddingProvider } from "../../src/embeddings/index.js";

describe("embedding request timeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("abandons a provider that never answers instead of hanging ingestion", async () => {
    const fetchMock = vi.fn(
      (_url: unknown, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason as Error));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenAIEmbeddingProvider({ provider: "openai", api_key: "k", max_retries: 2 });
    const outcome = provider.embed(["x"]).then(
      () => "resolved",
      (err: unknown) => (err instanceof Error ? err.message : "other"),
    );
    await vi.advanceTimersByTimeAsync(300_000);
    expect(await outcome).toMatch(/timed out/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
