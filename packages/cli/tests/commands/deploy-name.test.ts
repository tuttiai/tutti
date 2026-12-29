import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

import { deployCommand, type DeployRunner } from "../../src/commands/deploy.js";

const EVIL_KEY = "api$(touch pwned)";

describe("deployCommand with an agent name that is not shell-safe", () => {
  let dir: string;
  let outDir: string;
  let runner: DeployRunner;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tutti-deploy-name-"));
    outDir = join(dir, "out");
    vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
      throw new Error("__exit__:" + String(code ?? 0));
    }) as never);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    runner = { which: () => true, spawn: () => ({ status: 0 }) };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  function writeScore(): string {
    const path = resolve(dir, "tutti.score.mjs");
    // No deploy.name, so the agent key becomes the deployment name unchecked.
    writeFileSync(
      path,
      `export default {
        provider: { chat: async () => ({}) },
        agents: { ${JSON.stringify(EVIL_KEY)}: { name: "api", system_prompt: "h", voices: [], deploy: { target: "docker" } } },
      };`,
      "utf-8",
    );
    return path;
  }

  it("exits 1 before writing a script that embeds the name", async () => {
    const score = writeScore();

    await expect(deployCommand({ score, outDir }, runner)).rejects.toThrow("__exit__:1");

    const script = join(outDir, "deploy.sh");
    const written = existsSync(script) ? readFileSync(script, "utf-8") : "";
    expect(written).not.toContain("$(touch pwned)");
    expect(existsSync(script)).toBe(false);
  });
});
