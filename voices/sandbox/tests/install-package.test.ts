import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";
import { SessionSandbox } from "../src/sandbox.js";
import { execute } from "../src/executor.js";
import type { ExecResult } from "../src/executor.js";
import { createInstallPackageTool } from "../src/tools/install-package.js";

// Mocked so no test starts npm or reaches the registry. Kept in this file only:
// vi.mock applies to the whole file and would replace the real executor elsewhere.
vi.mock("../src/executor.js", () => ({ execute: vi.fn() }));

/** A finished npm install that exited cleanly. */
const INSTALLED: ExecResult = {
  stdout: "added 1 package",
  stderr: "",
  exit_code: 0,
  duration_ms: 1,
  truncated: false,
};

const ctx: ToolContext = {
  session_id: "test-session",
  agent_name: "test-agent",
};

let sandbox: SessionSandbox;

beforeEach(async () => {
  sandbox = new SessionSandbox("install-test-" + Date.now());
  await sandbox.init();
  vi.mocked(execute).mockReset();
  vi.mocked(execute).mockResolvedValue(INSTALLED);
});

afterEach(async () => {
  await sandbox.destroy();
});

describe("install_package", () => {
  it("rejects package names with shell metacharacters", async () => {
    const tool = createInstallPackageTool(sandbox);
    const result = await tool.execute(
      tool.parameters.parse({ name: "evil; rm -rf /", manager: "npm" }),
      ctx,
    );
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("Invalid package name");
  });

  it("rejects packages not on the allowlist", async () => {
    const tool = createInstallPackageTool(sandbox, {
      allowedPackages: ["lodash"],
    });
    const result = await tool.execute(
      tool.parameters.parse({ name: "express" }),
      ctx,
    );
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("not in the allowed list");
    expect(result.content).toContain("lodash");
  });

  it("allows packages on the allowlist", async () => {
    const tool = createInstallPackageTool(sandbox, {
      allowedPackages: ["is-odd"],
      timeout_ms: 30_000,
    });
    const result = await tool.execute(
      tool.parameters.parse({ name: "is-odd", manager: "npm" }),
      ctx,
    );
    expect(result.is_error).toBeUndefined();
    const body: unknown = JSON.parse(result.content);
    expect(body).toMatchObject({ package: "is-odd" });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("allows all packages when no allowlist is set", async () => {
    const tool = createInstallPackageTool(sandbox, { timeout_ms: 30_000 });
    const result = await tool.execute(
      tool.parameters.parse({ name: "is-odd", manager: "npm" }),
      ctx,
    );
    // Not blocked by an allowlist: the install command is handed to the executor.
    expect(result.content).not.toContain("not in the allowed list");
    expect(result.is_error).toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(1);
    expect(vi.mocked(execute).mock.calls[0]?.[0]).toContain("npm install");
    expect(vi.mocked(execute).mock.calls[0]?.[0]).toContain("is-odd");
  });

  it("defaults manager to npm", () => {
    const tool = createInstallPackageTool(sandbox);
    const parsed = tool.parameters.parse({ name: "lodash" });
    expect(parsed.manager).toBe("npm");
  });
});
