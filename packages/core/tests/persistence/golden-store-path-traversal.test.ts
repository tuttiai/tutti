/**
 * A golden case id names a file under `<store>/runs/`. An id that is not a
 * plain name must be refused, never resolved to a path outside the store.
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { JsonFileGoldenStore } from "../../src/eval/golden/json-file-store.js";
import type { GoldenCase, GoldenRun } from "../../src/eval/golden/types.js";

let root: string;
let store: JsonFileGoldenStore;
let outside: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "tutti-golden-traversal-"));
  const base = join(root, "store");
  mkdirSync(base);
  outside = join(root, "x.json");
  store = new JsonFileGoldenStore(base);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function makeCase(id: string): GoldenCase {
  return {
    id,
    name: "n",
    agent_id: "a",
    input: "i",
    scorers: [{ type: "exact" }],
    created_at: new Date("2026-04-15T12:00:00.000Z"),
  };
}

function makeRun(case_id: string): GoldenRun {
  return {
    id: "",
    case_id,
    ran_at: new Date("2026-04-15T12:05:00.000Z"),
    output: "o",
    tool_sequence: [],
    tokens: 1,
    scores: {},
    passed: true,
  };
}

const BAD_IDS = ["../../x", "..", "a/b", "a\\b", "x\0y", "a".repeat(129)];

describe("JsonFileGoldenStore ids", () => {
  it("refuses to write a run file outside the store", async () => {
    await expect(store.saveRun(makeRun("../../x"))).rejects.toThrow(/Invalid golden case id/);

    expect(existsSync(outside)).toBe(false);
  });

  it("refuses to read a file outside the store", async () => {
    writeFileSync(outside, JSON.stringify([{ id: "r", case_id: "../../x", ran_at: "2026-01-01T00:00:00.000Z" }]));

    await expect(store.listRuns("../../x")).rejects.toThrow(/Invalid golden case id/);
  });

  it("refuses to delete a file outside the store", async () => {
    writeFileSync(outside, "[]");

    await expect(store.deleteCase("../../x")).rejects.toThrow(/Invalid golden case id/);

    expect(readFileSync(outside, "utf8")).toBe("[]");
  });

  it("refuses an absolute path as an id", async () => {
    writeFileSync(outside, "[]");

    await expect(store.deleteCase(outside.slice(0, -".json".length))).rejects.toThrow(/Invalid golden case id/);

    expect(existsSync(outside)).toBe(true);
  });

  it.each(BAD_IDS)("refuses to save a case with id %j", async (id) => {
    await expect(store.saveCase(makeCase(id))).rejects.toThrow(/Invalid golden case id/);
  });

  it("still accepts generated and ordinary ids", async () => {
    const generated = await store.saveCase(makeCase(""));
    const named = await store.saveCase(makeCase("case_1.v2-final"));

    await store.saveRun(makeRun(generated.id));
    await store.saveRun(makeRun(named.id));

    expect(await store.listRuns(generated.id)).toHaveLength(1);
    expect(await store.listRuns(named.id)).toHaveLength(1);
    await store.deleteCase(named.id);
    expect(await store.getCase(named.id)).toBeNull();
  });
});
