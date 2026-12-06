import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import type { ToolContext } from "@tuttiai/types";

import { readFileTool } from "../src/tools/read-file.js";
import { listDirectoryTool } from "../src/tools/list-directory.js";
import { createDirectoryTool } from "../src/tools/create-directory.js";
import { moveFileTool } from "../src/tools/move-file.js";
import { searchFilesTool } from "../src/tools/search-files.js";

let testDir: string;
const ctx: ToolContext = { session_id: "s", agent_name: "a" };

beforeEach(() => {
  testDir = join(tmpdir(), `tutti-fs-correct-${randomUUID()}`);
  mkdirSync(testDir, { recursive: true });
});

afterEach(() => {
  rmSync(testDir, { recursive: true, force: true });
});

describe("read_file", () => {
  it("refuses to decode a binary file as utf-8 and points at base64", async () => {
    const file = join(testDir, "image.bin");
    writeFileSync(file, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0xff, 0xfe]));
    const result = await readFileTool.execute(
      readFileTool.parameters.parse({ path: file }),
      ctx,
    );
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("base64");
  });

  it("still returns binary content when base64 is requested", async () => {
    const file = join(testDir, "image.bin");
    writeFileSync(file, Buffer.from([0x00, 0x01, 0x02]));
    const result = await readFileTool.execute(
      readFileTool.parameters.parse({ path: file, encoding: "base64" }),
      ctx,
    );
    expect(result.is_error).toBeUndefined();
    expect(result.content).toBe("AAEC");
  });
});

describe("list_directory", () => {
  it("caps an unbounded listing and says how many entries were left out", async () => {
    for (let i = 0; i < 1200; i++) writeFileSync(join(testDir, `f${i}.txt`), "x");
    const result = await listDirectoryTool.execute(
      listDirectoryTool.parameters.parse({ path: testDir }),
      ctx,
    );
    expect(result.is_error).toBeUndefined();
    expect(result.content.split("\n").length).toBeLessThan(1100);
    expect(result.content).toContain("truncated");
  });
});

describe("create_directory", () => {
  it("reports an error when the path is an existing file", async () => {
    const file = join(testDir, "taken");
    writeFileSync(file, "x");
    const result = await createDirectoryTool.execute(
      createDirectoryTool.parameters.parse({ path: file }),
      ctx,
    );
    expect(result.is_error).toBe(true);
  });
});

describe("move_file", () => {
  it("blames the missing destination folder, not the source", async () => {
    const src = join(testDir, "a.txt");
    writeFileSync(src, "x");
    const result = await moveFileTool.execute(
      moveFileTool.parameters.parse({ source: src, destination: join(testDir, "nope", "b.txt") }),
      ctx,
    );
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("nope");
    expect(result.content).not.toContain(`"${src}"`);
  });
});

describe("search_files", () => {
  it("skips binary files", async () => {
    writeFileSync(join(testDir, "bin.dat"), Buffer.concat([Buffer.from("needle"), Buffer.from([0, 1, 2])]));
    writeFileSync(join(testDir, "text.txt"), "needle\n");
    const result = await searchFilesTool.execute(
      searchFilesTool.parameters.parse({ directory: testDir, pattern: "needle" }),
      ctx,
    );
    expect(result.content).toContain("text.txt");
    expect(result.content).not.toContain("bin.dat");
  });

  it("skips files over the size cap instead of loading them", async () => {
    writeFileSync(join(testDir, "huge.txt"), "needle\n" + "x".repeat(11_000_000));
    writeFileSync(join(testDir, "small.txt"), "needle\n");
    const result = await searchFilesTool.execute(
      searchFilesTool.parameters.parse({ directory: testDir, pattern: "needle" }),
      ctx,
    );
    expect(result.content).toContain("small.txt");
    expect(result.content).not.toContain("huge.txt");
  });

  it("caps the number of matching lines returned", async () => {
    writeFileSync(join(testDir, "many.txt"), "needle\n".repeat(5000));
    const result = await searchFilesTool.execute(
      searchFilesTool.parameters.parse({ directory: testDir, pattern: "needle" }),
      ctx,
    );
    expect(result.content.split("\n").length).toBeLessThan(700);
    expect(result.content).toContain("truncated");
  });
});
