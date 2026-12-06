import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Key-shaped string that SecretsManager.redact already matches (Anthropic pattern).
const FAKE_KEY = "sk-ant-" + "a".repeat(30);

vi.mock("../../src/logger.js", () => ({ logger: { error: vi.fn(), level: "info" } }));

vi.mock("@tuttiai/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tuttiai/core")>();
  class FailingRuntime {
    readonly events = { on: vi.fn() };
    run(): Promise<never> {
      return Promise.reject(new Error("401 invalid x-api-key: " + FAKE_KEY));
    }
  }
  return {
    ...actual,
    TuttiRuntime: FailingRuntime,
    ScoreLoader: { load: vi.fn().mockResolvedValue({ agents: { assistant: {} }, provider: {} }) },
  };
});

const { runCommand } = await import("../../src/commands/run.js");

let dir: string;
let written: string;
const originalExit = process.exit;
const originalWrite = process.stderr.write.bind(process.stderr);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tutti-run-redact-"));
  writeFileSync(join(dir, "tutti.score.ts"), "export default {};\n");
  written = "";
  process.stderr.write = ((chunk: string | Uint8Array): boolean => {
    written += String(chunk);
    return true;
  }) as typeof process.stderr.write;
  process.exit = ((code?: number) => {
    throw new Error("exit:" + String(code));
  }) as typeof process.exit;
});

afterEach(() => {
  process.stderr.write = originalWrite;
  process.exit = originalExit;
  rmSync(dir, { recursive: true, force: true });
});

describe("runCommand one-shot mode", () => {
  it("does not print a key that appears in a provider error message", async () => {
    await expect(
      runCommand(join(dir, "tutti.score.ts"), { prompt: "hi" }),
    ).rejects.toThrow("exit:1");

    expect(written).toContain("Error:");
    expect(written).not.toContain(FAKE_KEY);
  });
});
