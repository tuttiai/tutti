import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, statSync, chmodSync, symlinkSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import type { ToolContext } from "@tuttiai/types";

let failWrites = false;

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    // Simulates a disk filling up half way through writing: some bytes land, then it throws.
    writeFile: async (path: string, data: string, enc: BufferEncoding) => {
      if (!failWrites) return actual.writeFile(path, data, enc);
      await actual.writeFile(path, data.slice(0, 3), enc);
      throw new Error("ENOSPC: no space left on device");
    },
  };
});

const { writeFileTool } = await import("../src/tools/write-file.js");

let testDir: string;
const ctx: ToolContext = { session_id: "s", agent_name: "a" };

beforeEach(() => {
  testDir = join(tmpdir(), `tutti-fs-atomic-${randomUUID()}`);
  mkdirSync(testDir, { recursive: true });
  failWrites = false;
});

afterEach(() => {
  failWrites = false;
  rmSync(testDir, { recursive: true, force: true });
});

describe("write_file", () => {
  it("leaves the original intact and no temp file behind when the write fails part way", async () => {
    const file = join(testDir, "keep.txt");
    writeFileSync(file, "original content");
    failWrites = true;
    const result = await writeFileTool.execute(
      writeFileTool.parameters.parse({ path: file, content: "replacement content" }),
      ctx,
    );
    expect(result.is_error).toBe(true);
    expect(readFileSync(file, "utf-8")).toBe("original content");
    expect(readdirSync(testDir)).toEqual(["keep.txt"]);
  });

  it("keeps the permissions of the file it replaces", async () => {
    const file = join(testDir, "run.sh");
    writeFileSync(file, "#!/bin/sh\n");
    chmodSync(file, 0o755);
    await writeFileTool.execute(writeFileTool.parameters.parse({ path: file, content: "#!/bin/sh\necho hi\n" }), ctx);
    expect(statSync(file).mode & 0o777).toBe(0o755);
    expect(readFileSync(file, "utf-8")).toContain("echo hi");
  });

  it("writes through a symlink rather than replacing it", async () => {
    const real = join(testDir, "real.txt");
    const link = join(testDir, "link.txt");
    writeFileSync(real, "old");
    symlinkSync(real, link);
    await writeFileTool.execute(writeFileTool.parameters.parse({ path: link, content: "new" }), ctx);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readFileSync(real, "utf-8")).toBe("new");
  });
});
