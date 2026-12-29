import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadFromFile } from "../src/sources/file.js";
import { loadFromUrl } from "../src/sources/url.js";

describe("loadFromUrl caps", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("gives up on a server that never answers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: unknown, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
      ),
    );
    const outcome = loadFromUrl("https://public.example/slow.txt").then(
      () => "resolved",
      (err: unknown) => (err instanceof Error ? err.message : "other"),
    );
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await outcome).toMatch(/abort|timed out/i);
  });

  it("stops reading a body with no content-length once it passes the cap", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(1_000_000);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 200) controller.close();
        else controller.enqueue(chunk);
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    await expect(loadFromUrl("https://public.example/big.txt")).rejects.toThrow(/too large|cap/i);
    expect(pulled).toBeLessThan(60);
  });
});

describe("loadFromFile caps", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "rag-file-cap-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("refuses a file larger than the remote document cap without reading it", async () => {
    const file = join(dir, "huge.txt");
    const handle = await open(file, "w");
    await handle.truncate(26_000_000);
    await handle.close();
    await expect(loadFromFile(file)).rejects.toThrow(/too large/i);
  });
});
