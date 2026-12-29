import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import type { ToolContext } from "@tuttiai/types";

let renameCode: string | null = null;
let tempWriteCode: string | null = null;

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    rename: async (from: string, to: string) => {
      if (renameCode !== null) throw Object.assign(new Error(`${renameCode}: simulated`), { code: renameCode });
      return actual.rename(from, to);
    },
    writeFile: async (path: string, data: string, enc: BufferEncoding) => {
      if (tempWriteCode !== null && path.endsWith(".tmp")) {
        throw Object.assign(new Error(`${tempWriteCode}: simulated`), { code: tempWriteCode });
      }
      return actual.writeFile(path, data, enc);
    },
  };
});

const { moveFileTool } = await import("../src/tools/move-file.js");
const { writeFileTool } = await import("../src/tools/write-file.js");

let testDir: string;
const ctx: ToolContext = { session_id: "s", agent_name: "a" };

beforeEach(() => {
  testDir = join(tmpdir(), `tutti-fs-edges-${randomUUID()}`);
  mkdirSync(testDir, { recursive: true });
  renameCode = null;
  tempWriteCode = null;
});

afterEach(() => {
  renameCode = null;
  tempWriteCode = null;
  rmSync(testDir, { recursive: true, force: true });
});

describe("move_file across devices", () => {
  it("copies then removes a file when rename fails with EXDEV", async () => {
    const src = join(testDir, "a.txt");
    const dest = join(testDir, "b.txt");
    writeFileSync(src, "payload");
    renameCode = "EXDEV";
    const result = await moveFileTool.execute(moveFileTool.parameters.parse({ source: src, destination: dest }), ctx);
    expect(result.is_error).toBeUndefined();
    expect(result.content).toBe(`Moved ${src} → ${dest}`);
    expect(readFileSync(dest, "utf-8")).toBe("payload");
    expect(existsSync(src)).toBe(false);
  });

  it("copies then removes a directory tree when rename fails with EXDEV", async () => {
    const src = join(testDir, "dir");
    mkdirSync(join(src, "nested"), { recursive: true });
    writeFileSync(join(src, "nested", "f.txt"), "deep");
    const dest = join(testDir, "moved");
    renameCode = "EXDEV";
    const result = await moveFileTool.execute(moveFileTool.parameters.parse({ source: src, destination: dest }), ctx);
    expect(result.is_error).toBeUndefined();
    expect(readFileSync(join(dest, "nested", "f.txt"), "utf-8")).toBe("deep");
    expect(existsSync(src)).toBe(false);
  });

  it("replaces an existing destination file when overwrite is true", async () => {
    const src = join(testDir, "a.txt");
    const dest = join(testDir, "b.txt");
    writeFileSync(src, "new");
    writeFileSync(dest, "old");
    renameCode = "EXDEV";
    const result = await moveFileTool.execute(
      moveFileTool.parameters.parse({ source: src, destination: dest, overwrite: true }),
      ctx,
    );
    expect(result.is_error).toBeUndefined();
    expect(readFileSync(dest, "utf-8")).toBe("new");
  });

  it("does not fall back for other rename failures and keeps the source", async () => {
    const src = join(testDir, "a.txt");
    writeFileSync(src, "payload");
    renameCode = "EACCES";
    const result = await moveFileTool.execute(
      moveFileTool.parameters.parse({ source: src, destination: join(testDir, "b.txt") }),
      ctx,
    );
    expect(result.is_error).toBe(true);
    expect(existsSync(src)).toBe(true);
    expect(existsSync(join(testDir, "b.txt"))).toBe(false);
  });
});

describe("write_file when the temp file cannot be created", () => {
  it.each(["EACCES", "EPERM"])("writes the target in place on %s", async (code) => {
    const file = join(testDir, "keep.txt");
    writeFileSync(file, "original");
    tempWriteCode = code;
    const result = await writeFileTool.execute(writeFileTool.parameters.parse({ path: file, content: "replacement" }), ctx);
    expect(result.is_error).toBeUndefined();
    expect(readFileSync(file, "utf-8")).toBe("replacement");
    expect(readdirSync(testDir)).toEqual(["keep.txt"]);
  });

  it("still reports other temp-file failures as errors and leaves the original", async () => {
    const file = join(testDir, "keep.txt");
    writeFileSync(file, "original");
    tempWriteCode = "ENOSPC";
    const result = await writeFileTool.execute(writeFileTool.parameters.parse({ path: file, content: "replacement" }), ctx);
    expect(result.is_error).toBe(true);
    expect(readFileSync(file, "utf-8")).toBe("original");
  });

  it("uses the atomic path when nothing is refused", async () => {
    const file = join(testDir, "fresh.txt");
    const result = await writeFileTool.execute(writeFileTool.parameters.parse({ path: file, content: "hello" }), ctx);
    expect(result.is_error).toBeUndefined();
    expect(readFileSync(file, "utf-8")).toBe("hello");
  });
});
