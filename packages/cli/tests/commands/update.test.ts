import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({ spawnSync: vi.fn(), execSync: vi.fn() }));
vi.mock("node:child_process", () => ({ spawnSync: mocks.spawnSync, execSync: mocks.execSync }));

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { updateCommand } from "../../src/commands/update.js";

type Call = [string, string[], { shell?: boolean }];

function calls(): Call[] {
  return mocks.spawnSync.mock.calls as Call[];
}

describe("updateCommand", () => {
  let dir: string;
  const cwd = process.cwd();

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tutti-update-"));
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ dependencies: { "@tuttiai/core": "^0.1.0" } }),
    );
    process.chdir(dir);
    mocks.spawnSync.mockReset();
    mocks.execSync.mockReset();
    mocks.spawnSync.mockImplementation((_cmd: string, args: string[]) => ({
      status: 0,
      stdout: args[0] === "view" ? "9.9.9\n" : "",
    }));
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("never builds a shell command string", () => {
    updateCommand();
    expect(mocks.execSync).not.toHaveBeenCalled();
    expect(calls().length).toBeGreaterThan(0);
    for (const [, args, options] of calls()) {
      expect(Array.isArray(args)).toBe(true);
      expect(options.shell).toBe(false);
    }
  });

  it("installs the hard-coded package names as argv elements", () => {
    updateCommand();
    const install = calls().find(([cmd, args]) => cmd === "npm" && args[0] === "install");
    expect(install?.[1]).toEqual(["install", "@tuttiai/core@latest"]);
  });
});
