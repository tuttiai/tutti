import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { attempt, describeError, pathInside, writeFileAtomic } from "../../src/state/atomic-write.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tutti-atomic-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("writeFileAtomic", () => {
  it("replaces the file and leaves no temporary file", () => {
    writeFileAtomic(join(dir, "a.json"), "one");
    writeFileAtomic(join(dir, "a.json"), "two");
    expect(readFileSync(join(dir, "a.json"), "utf8")).toBe("two");
    expect(readdirSync(dir)).toEqual(["a.json"]);
  });

  it("throws and cleans up when the directory is missing", () => {
    expect(() => writeFileAtomic(join(dir, "missing", "a.json"), "x")).toThrow();
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("attempt", () => {
  it("resolves with the work's result", async () => {
    await expect(attempt(() => 3)).resolves.toBe(3);
  });

  it("rejects with an Error whatever was thrown", async () => {
    await expect(attempt(() => { throw "plain"; })).rejects.toThrow("plain");
    expect(describeError(new Error("m"))).toBe("m");
  });
});

describe("pathInside", () => {
  it("names a file, or a nested one, inside the directory", () => {
    expect(pathInside(dir, "a.json")).toBe(join(dir, "a.json"));
    expect(pathInside(dir, join("session", "3.json"))).toBe(join(dir, "session", "3.json"));
  });

  it.each([
    ["a parent reference", ".."],
    ["a climb into a sibling", join("..", "other", "a.json")],
    ["a climb out of a nested name", join("session", "..", "..", "a.json")],
    ["an absolute path", "/etc/passwd"],
    ["an empty name", ""],
    ["the directory itself", "."],
  ])("refuses %s", (_label, name) => {
    expect(() => pathInside(dir, name)).toThrow("outside its store's directory");
  });

  it("refuses a sibling whose name only starts with the directory's", () => {
    expect(() => pathInside(dir, join("..", `${basename(dir)}-evil`, "a.json"))).toThrow("outside its store's directory");
  });
});
