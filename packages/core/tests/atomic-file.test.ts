import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { describe, expect, it } from "vitest";

import { pathInside } from "../src/atomic-file.js";

const dir = join(tmpdir(), "tutti-sessions");

describe("pathInside", () => {
  it("names a file inside the directory", () => {
    expect(pathInside(dir, "abc.json")).toBe(join(dir, "abc.json"));
  });

  it.each([
    ["a parent reference", ".."],
    ["a climb into a sibling", join("..", "other", "abc.json")],
    ["an absolute path", "/etc/passwd"],
    ["an empty name", ""],
    ["the directory itself", "."],
  ])("refuses %s", (_label, name) => {
    expect(() => pathInside(dir, name)).toThrow("outside the store's directory");
  });

  it("refuses a sibling whose name only starts with the directory's", () => {
    expect(() => pathInside(dir, join("..", `${basename(dir)}-evil`, "abc.json"))).toThrow(
      "outside the store's directory",
    );
  });
});
