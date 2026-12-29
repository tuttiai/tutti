import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FilesystemVoice } from "../src/index.js";
import { PathSanitizer, PathTraversalError } from "../src/utils/sanitize.js";

describe("PathSanitizer hardening", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tutti-fs-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("rejects a sibling directory that shares the base directory's name as a prefix", async () => {
    const base = join(dir, "work");
    const sibling = join(dir, "work-evil");
    await mkdir(base);
    await mkdir(sibling);
    expect(() => PathSanitizer.sanitize(join(sibling, "secret.txt"), base)).toThrow(PathTraversalError);
  });

  it("rejects ../ traversal out of the base directory", async () => {
    const base = join(dir, "work");
    await mkdir(base);
    expect(() => PathSanitizer.sanitize(join(base, "..", "outside.txt"), base)).toThrow(PathTraversalError);
  });

  it("rejects a symlink inside the base directory that points outside it", async () => {
    const base = join(dir, "work");
    const outside = join(dir, "outside");
    await mkdir(base);
    await mkdir(outside);
    await writeFile(join(outside, "secret.txt"), "s3cret");
    await symlink(outside, join(base, "link"));
    expect(() => PathSanitizer.sanitize(join(base, "link", "secret.txt"), base)).toThrow(PathTraversalError);
  });

  it("still accepts a plain file inside the base directory", async () => {
    const base = join(dir, "work");
    await mkdir(base);
    expect(PathSanitizer.sanitize(join(base, "ok.txt"), base)).toBe(join(base, "ok.txt"));
  });

  it("blocks the real home .ssh directory, not a literal ~ folder", () => {
    expect(() => PathSanitizer.assertSafe(join(homedir(), ".ssh", "id_ed25519"))).toThrow(PathTraversalError);
    expect(() => PathSanitizer.assertSafe("~/.aws/credentials")).toThrow(PathTraversalError);
  });

  it("blocks a symlink that points at a protected system path", async () => {
    const link = join(dir, "innocent.txt");
    await symlink("/etc/passwd", link);
    expect(() => PathSanitizer.assertSafe(link)).toThrow(PathTraversalError);
  });

  it("does not block a file that merely shares a prefix with a protected path", () => {
    expect(() => PathSanitizer.assertSafe("/etc/hosts.example-notes")).not.toThrow();
  });
});

describe("filesystem tools over symlinks", () => {
  const voice = new FilesystemVoice();
  const ctx = { session_id: "s1", agent_name: "test" };
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "tutti-fs-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("read_file refuses a symlink to /etc/passwd", async () => {
    const link = join(dir, "notes.txt");
    await symlink("/etc/passwd", link);
    const tool = voice.tools.find((t) => t.name === "read_file");
    const result = await tool?.execute({ path: link, encoding: "utf-8" }, ctx);
    expect(result?.is_error).toBe(true);
    expect(result?.content).toContain("system path not allowed");
  });
});
