import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { existsSync, readFileSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

// The real logger pulls in all of @tuttiai/core (pino and its transports). That
// cold import used to run inside the first test and blew its timeout on a
// loaded host, so the logger is mocked and init.js is imported once at load,
// outside any test's clock.
vi.mock("../../src/logger.js", () => ({ logger: { error: vi.fn() } }));

const { initCommand } = await import("../../src/commands/init.js");

const originalCwd = process.cwd;
const originalExit = process.exit;

let testDir: string;

beforeEach(() => {
  testDir = join(tmpdir(), `tutti-cli-test-${randomUUID()}`);
  mkdirSync(testDir, { recursive: true });
  process.cwd = () => testDir;
});

afterEach(() => {
  process.cwd = originalCwd;
  process.exit = originalExit;
  rmSync(testDir, { recursive: true, force: true });
});

describe("initCommand", () => {
  it("creates all expected files in the project directory", async () => {
    await initCommand("my-project", "minimal");

    const projectDir = join(testDir, "my-project");
    expect(existsSync(projectDir)).toBe(true);

    const expectedFiles = [
      "package.json",
      "tsconfig.json",
      "tutti.score.ts",
      ".env.example",
      ".gitignore",
      "README.md",
    ];

    for (const file of expectedFiles) {
      expect(existsSync(join(projectDir, file))).toBe(true);
    }
  });

  it("writes valid JSON in package.json", async () => {
    await initCommand("json-test", "minimal");

    const pkgPath = join(testDir, "json-test", "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));

    expect(pkg.name).toBe("json-test");
    expect(pkg.version).toBe("0.0.1");
    expect(pkg.type).toBe("module");
    expect(pkg.dependencies["@tuttiai/core"]).toBeDefined();
    expect(pkg.dependencies["@tuttiai/types"]).toBeDefined();
    expect(pkg.devDependencies.tsx).toBeDefined();
    expect(pkg.devDependencies.typescript).toBeDefined();
  });

  it("writes valid JSON in tsconfig.json", async () => {
    await initCommand("tsconfig-test", "minimal");

    const tscPath = join(testDir, "tsconfig-test", "tsconfig.json");
    const tsconfig = JSON.parse(readFileSync(tscPath, "utf-8"));

    expect(tsconfig.compilerOptions.strict).toBe(true);
    expect(tsconfig.compilerOptions.target).toBe("ES2022");
  });

  it("writes a valid tutti.score.ts with defineScore import", async () => {
    await initCommand("score-test", "minimal");

    const scorePath = join(testDir, "score-test", "tutti.score.ts");
    const content = readFileSync(scorePath, "utf-8");

    expect(content).toContain('import { defineScore, AnthropicProvider }');
    expect(content).toContain("export default defineScore(");
    expect(content).toContain("AnthropicProvider()");
  });

  it("writes a tutti.score.ts that defaults to claude-sonnet-5-5", async () => {
    await initCommand("model-test", "minimal");

    const scorePath = join(testDir, "model-test", "tutti.score.ts");
    const content = readFileSync(scorePath, "utf-8");

    expect(content).toContain('default_model: "claude-sonnet-5-5"');
    expect(content).not.toContain("claude-sonnet-4-20250514");
  });

  it("writes .env.example with ANTHROPIC_API_KEY placeholder", async () => {
    await initCommand("env-test", "minimal");

    const envPath = join(testDir, "env-test", ".env.example");
    const content = readFileSync(envPath, "utf-8");

    expect(content).toContain("ANTHROPIC_API_KEY=your_key_here");
  });

  it("writes .gitignore that excludes .env", async () => {
    await initCommand("git-test", "minimal");

    const gitignorePath = join(testDir, "git-test", ".gitignore");
    const content = readFileSync(gitignorePath, "utf-8");

    expect(content).toContain("node_modules");
    expect(content).toContain(".env");
  });

  it("writes README with the project name", async () => {
    await initCommand("readme-test", "minimal");

    const readmePath = join(testDir, "readme-test", "README.md");
    const content = readFileSync(readmePath, "utf-8");

    expect(content).toContain("# readme-test");
    expect(content).toContain("Tutti");
  });

  it("exits with code 1 if directory already exists", async () => {
    mkdirSync(join(testDir, "existing-dir"));

    let exitCode: number | undefined;
    process.exit = ((code?: number) => {
      exitCode = code;
      throw new Error("process.exit called");
    }) as never;

    await expect(initCommand("existing-dir", "minimal")).rejects.toThrow(
      "process.exit called",
    );
    expect(exitCode).toBe(1);
  });

  it("does not create files outside the project directory", async () => {
    await initCommand("sandboxed", "minimal");

    expect(existsSync(join(testDir, "sandboxed"))).toBe(true);
    expect(existsSync(join(testDir, "package.json"))).toBe(false);
    expect(existsSync(join(testDir, "tutti.score.ts"))).toBe(false);
  });
  it.each(["../escaped", "../../escaped", "a/../../escaped"])(
    "refuses a project name that resolves outside the working directory: %s",
    async (name) => {
      // The cwd is nested two levels down so a traversal lands inside testDir
      // and is cleaned up by afterEach even if the bug is present.
      const cwd = join(testDir, "work", "inner");
      mkdirSync(cwd, { recursive: true });
      process.cwd = () => cwd;
      process.exit = ((code?: number) => {
        throw new Error("exit:" + String(code));
      }) as typeof process.exit;

      await expect(initCommand(name, "minimal")).rejects.toThrow("exit:1");

      expect(existsSync(join(testDir, "work", "escaped"))).toBe(false);
      expect(existsSync(join(testDir, "escaped"))).toBe(false);
    },
  );
});
