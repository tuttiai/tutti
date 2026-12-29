import { describe, expect, it } from "vitest";

import { claimApproval } from "../../src/interrupt/claim.js";
import { MemoryInterruptStore } from "../../src/interrupt/memory-store.js";
import type { InterruptStore } from "../../src/interrupt/store.js";
import { runToolWithTwoResumers } from "./concurrent-resumers.js";

const input = { session_id: "s1", tool_name: "danger_tool", tool_args: {} };

describe("MemoryInterruptStore.claimResume", () => {
  it("claims a resolved request once and refuses every later claim", async () => {
    const store = new MemoryInterruptStore();
    const r = await store.create(input);
    await store.resolve(r.interrupt_id, "approved");

    expect(await store.claimResume(r.interrupt_id)).toBe(true);
    expect(await store.claimResume(r.interrupt_id)).toBe(false);
  });

  it("lets exactly one of many concurrent claimants win", async () => {
    const store = new MemoryInterruptStore();
    const r = await store.create(input);
    await store.resolve(r.interrupt_id, "approved");

    const wins = await Promise.all(Array.from({ length: 20 }, () => store.claimResume(r.interrupt_id)));

    expect(wins.filter(Boolean)).toHaveLength(1);
  });

  it("refuses a claim on a request that is still pending, then allows it once resolved", async () => {
    const store = new MemoryInterruptStore();
    const r = await store.create(input);

    expect(await store.claimResume(r.interrupt_id)).toBe(false);
    await store.resolve(r.interrupt_id, "denied");
    expect(await store.claimResume(r.interrupt_id)).toBe(true);
  });

  it("refuses a claim on an unknown id", async () => {
    expect(await new MemoryInterruptStore().claimResume("nope")).toBe(false);
  });

  it("keeps claims apart per request", async () => {
    const store = new MemoryInterruptStore();
    const a = await store.create(input);
    const b = await store.create(input);
    await store.resolve(a.interrupt_id, "approved");
    await store.resolve(b.interrupt_id, "approved");

    expect(await store.claimResume(a.interrupt_id)).toBe(true);
    expect(await store.claimResume(b.interrupt_id)).toBe(true);
  });
});

describe("claimApproval", () => {
  it("answers true every time for a store with no claimResume, as before", async () => {
    const legacy: InterruptStore = {
      create: () => Promise.reject(new Error("unused")),
      get: () => Promise.resolve(null),
      resolve: () => Promise.reject(new Error("unused")),
      listPending: () => Promise.resolve([]),
      listBySession: () => Promise.resolve([]),
    };

    expect(await claimApproval(legacy, "x")).toBe(true);
    expect(await claimApproval(legacy, "x")).toBe(true);
  });
});

describe("two runtimes told the same approval at once", () => {
  it("runs the tool once on the memory store", async () => {
    expect(await runToolWithTwoResumers(new MemoryInterruptStore())).toBe(1);
  });
});
