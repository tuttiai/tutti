import { describe, expect, it } from "vitest";

import {
  InMemoryRunCostStore,
  getDailyCost,
  getMonthlyCost,
  startOfUtcDay,
} from "../src/run-cost-store.js";

const rec = (id: string, iso: string, cost: number) => ({
  run_id: id,
  agent_name: "a",
  started_at: new Date(iso),
  cost_usd: cost,
  total_tokens: 10,
});

describe("InMemoryRunCostStore totals across eviction", () => {
  it("keeps the daily total after the cap evicts that day's records", async () => {
    const store = new InMemoryRunCostStore({ max_records: 3 });
    const now = new Date("2026-12-05T12:00:00Z");
    for (let i = 0; i < 4; i++) await store.record(rec(`d${i}`, "2026-12-05T08:00:00Z", 0.5));
    expect(await getDailyCost(store, now)).toBeCloseTo(2, 9);

    // Fill well past the cap with a later day; every 5 December record is evicted.
    for (let i = 0; i < 10; i++) await store.record(rec(`n${i}`, "2026-12-06T08:00:00Z", 1));

    expect((await store.list({ since: startOfUtcDay(now), until: new Date("2026-12-06T00:00:00Z") }))).toHaveLength(0);
    expect(await getDailyCost(store, now)).toBeCloseTo(12, 9);
    expect(await store.sumSince(new Date("2026-12-06T00:00:00Z"))).toBeCloseTo(10, 9);
  });

  it("keeps the monthly total and separates days after eviction", async () => {
    const store = new InMemoryRunCostStore({ max_records: 2 });
    const now = new Date("2026-12-20T12:00:00Z");
    await store.record(rec("nov", "2026-11-30T23:59:59Z", 100));
    await store.record(rec("a", "2026-12-01T00:00:00Z", 1));
    await store.record(rec("b", "2026-12-10T10:00:00Z", 2));
    await store.record(rec("c", "2026-12-20T09:00:00Z", 4));
    await store.record(rec("d", "2026-12-20T10:00:00Z", 8));

    expect((await store.list()).map((r) => r.run_id).sort()).toEqual(["c", "d"]);
    expect(await getMonthlyCost(store, now)).toBeCloseTo(15, 9);
    expect(await getDailyCost(store, now)).toBeCloseTo(12, 9);
    expect(await store.sumSince(new Date("2026-11-30T00:00:00Z"))).toBeCloseTo(115, 9);
  });

  it("does not change totals for a store that never evicts", async () => {
    const store = new InMemoryRunCostStore({ max_records: 100 });
    await store.record(rec("x", "2026-12-05T01:00:00Z", 0.25));
    await store.record(rec("y", "2026-12-05T23:00:00Z", 0.75));
    expect(await getDailyCost(store, new Date("2026-12-05T12:00:00Z"))).toBeCloseTo(1, 9);
    expect(await getDailyCost(store, new Date("2026-12-06T12:00:00Z"))).toBe(0);
  });

  it("filters a mid-day cutoff by retained records and still counts later whole days", async () => {
    const store = new InMemoryRunCostStore();
    await store.record(rec("early", "2026-12-05T06:00:00Z", 1));
    await store.record(rec("late", "2026-12-05T18:00:00Z", 2));
    await store.record(rec("next", "2026-12-06T02:00:00Z", 4));
    expect(await store.sumSince(new Date("2026-12-05T12:00:00Z"))).toBeCloseTo(6, 9);
    expect(await store.sumSince(new Date("2026-12-07T00:00:00Z"))).toBe(0);
  });

  it("starts from zero after reset", async () => {
    const store = new InMemoryRunCostStore({ max_records: 1 });
    await store.record(rec("x", "2026-12-05T01:00:00Z", 5));
    store.reset();
    expect(await store.sumSince(new Date("2026-12-05T00:00:00Z"))).toBe(0);
  });

  it("does not count a rejected record in any total", async () => {
    const store = new InMemoryRunCostStore();
    await expect(store.record(rec("bad", "2026-12-05T01:00:00Z", Number.NaN))).rejects.toThrow();
    expect(await store.sumSince(new Date("2026-12-05T00:00:00Z"))).toBe(0);
  });
});
