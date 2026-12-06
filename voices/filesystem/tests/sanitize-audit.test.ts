import { mkdtemp, mkdir, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PathSanitizer, PathTraversalError } from "../src/utils/sanitize.js";

describe("PathSanitizer dangling symlinks, NUL bytes and encodings", () => {
  let dir: string;
  let base: string;
  let outside: string;

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), "tutti-fs-audit-")));
    base = join(dir, "work");
    outside = join(dir, "outside");
    await mkdir(base);
    await mkdir(outside);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("rejects a dangling symlink whose target is outside the base directory", async () => {
    await symlink(join(outside, "not-yet.txt"), join(base, "dangling"));
    expect(() => PathSanitizer.sanitize(join(base, "dangling"), base)).toThrow(PathTraversalError);
  });

  it("rejects a path below a dangling symlink to a missing outside directory", async () => {
    await symlink(join(outside, "missing-dir"), join(base, "dangling"));
    expect(() => PathSanitizer.sanitize(join(base, "dangling", "x.txt"), base)).toThrow(PathTraversalError);
  });

  it("rejects a dangling symlink chained through another symlink to outside", async () => {
    await symlink(join(outside, "target"), join(base, "second"));
    await symlink(join(base, "second"), join(base, "first"));
    expect(() => PathSanitizer.sanitize(join(base, "first"), base)).toThrow(PathTraversalError);
  });

  it("accepts a dangling symlink whose target stays inside the base directory", async () => {
    await symlink(join(base, "later.txt"), join(base, "inside"));
    expect(PathSanitizer.sanitize(join(base, "inside"), base)).toBe(join(base, "inside"));
  });

  it("refuses a symlink loop instead of hanging", async () => {
    await symlink(join(base, "loop"), join(base, "loop"));
    expect(() => PathSanitizer.sanitize(join(base, "loop"), base)).toThrow();
  });

  it("rejects a NUL byte in sanitize and in assertSafe", () => {
    expect(() => PathSanitizer.sanitize(join(base, "a\0.txt"), base)).toThrow(PathTraversalError);
    expect(() => PathSanitizer.assertSafe("/etc/passwd\0.txt")).toThrow(PathTraversalError);
  });

  it.each(["%2e%2e/x", "..%2fx", "sub/%2e%2e/%2e%2e/x"])("keeps %s as a literal name inside the base directory", (name) => {
    expect(PathSanitizer.sanitize(join(base, name), base).startsWith(base)).toBe(true);
  });

  it("rejects a backslash traversal only where backslash is a separator", () => {
    const attempt = (): string => PathSanitizer.sanitize(join(base, "..\\..\\x"), base);
    if (process.platform === "win32") expect(attempt).toThrow(PathTraversalError);
    else expect(attempt()).toContain("..\\..\\x");
  });

  it.each(["/etc/sudoers", "/etc/sudoers.d/90-x", "/var/run/docker.sock"])("denies %s", (path) => {
    expect(() => PathSanitizer.assertSafe(path)).toThrow(PathTraversalError);
  });
});
