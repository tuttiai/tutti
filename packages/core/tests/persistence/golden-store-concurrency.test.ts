/**
 * JsonFileGoldenStore keeps every case in one file and every case's runs in
 * another, and each save reads the file, changes it and writes it back. Saves
 * issued together in one process must not overwrite one another.
 */

import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { JsonFileGoldenStore } from "../../src/eval/golden/json-file-store.js";
import type { GoldenCase, GoldenRun } from "../../src/eval/golden/types.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tutti-golden-concurrency-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeCase(name: string): GoldenCase {
  return {
    id: "",
    name,
    agent_id: "assistant",
    input: name,
    scorers: [{ type: "exact" }],
    created_at: new Date("2026-04-15T12:00:00.000Z"),
  };
}

function makeRun(case_id: string, output: string): GoldenRun {
  return {
    id: "",
    case_id,
    ran_at: new Date("2026-04-15T12:05:00.000Z"),
    output,
    tool_sequence: [],
    tokens: 1,
    scores: {},
    passed: true,
  };
}

describe("JsonFileGoldenStore concurrent saves", () => {
  it("keeps every case when several are saved at once", async () => {
    const store = new JsonFileGoldenStore(dir);
    const names = ["a", "b", "c", "d", "e"];

    await Promise.all(names.map((name) => store.saveCase(makeCase(name))));

    const saved = (await store.listCases()).map((c) => c.name).sort();
    expect(saved).toEqual(names);
  });

  it("keeps every run of one case when several are saved at once", async () => {
    const store = new JsonFileGoldenStore(dir);
    const golden = await store.saveCase(makeCase("case"));
    const outputs = ["r1", "r2", "r3", "r4"];

    await Promise.all(outputs.map((output) => store.saveRun(makeRun(golden.id, output))));

    const saved = (await store.listRuns(golden.id)).map((r) => r.output).sort();
    expect(saved).toEqual(outputs);
  });

  it("leaves no temporary file behind", async () => {
    const store = new JsonFileGoldenStore(dir);

    await Promise.all(["a", "b", "c"].map((name) => store.saveCase(makeCase(name))));

    expect(readdirSync(dir).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });
});
