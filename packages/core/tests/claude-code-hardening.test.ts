/**
 * Hardening tests for the Claude Code provider: process-group kills, output
 * caps, session-id validation and redacted errors. The spawn is mocked.
 */

import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest } from "@tuttiai/types";

import { runClaudeCode } from "../src/providers/claude-code-process.js";
import { parseResult } from "../src/providers/claude-code-result.js";
import { ClaudeCodeSessions } from "../src/providers/claude-code-sessions.js";

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn }));

function fakeChild(pid?: number) {
  const child = Object.assign(new EventEmitter(), {
    pid,
    stdin: Object.assign(new EventEmitter(), { end: vi.fn() }),
    stdout: new EventEmitter(),
    stderr: new EventEmitter(),
    kill: vi.fn(),
  });
  spawn.mockReturnValueOnce(child);
  return child;
}

const base = { command: "claude", args: ["-p"], stdin: "", timeout_ms: 1_000, cwd: "/work" };

describe("runClaudeCode lifecycle", () => {
  beforeEach(() => {
    spawn.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("starts the child in its own process group", async () => {
    const child = fakeChild(10);
    const pending = runClaudeCode(base);
    child.emit("close", 0);
    await pending;
    expect(spawn.mock.calls[0]?.[2]).toMatchObject({ detached: true });
  });

  it("kills the whole process group on timeout", async () => {
    const kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    const child = fakeChild(4242);
    const pending = runClaudeCode(base);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(kill).toHaveBeenCalledWith(-4242, "SIGKILL");
    child.emit("close", null);
    expect((await pending).timed_out).toBe(true);
  });

  it("kills the whole process group on abort", async () => {
    const kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    const child = fakeChild(4243);
    const controller = new AbortController();
    const pending = runClaudeCode({ ...base, signal: controller.signal });
    controller.abort();
    expect(kill).toHaveBeenCalledWith(-4243, "SIGKILL");
    child.emit("close", null);
    expect((await pending).aborted).toBe(true);
  });

  it("resolves even when a grandchild keeps the pipes open after the kill", async () => {
    vi.spyOn(process, "kill").mockImplementation(() => true);
    fakeChild(4244);
    const pending = runClaudeCode(base);
    await vi.advanceTimersByTimeAsync(1_000 + 2_000);
    expect((await pending).timed_out).toBe(true);
  });

  it("stops a child whose stdout passes the cap and says so", async () => {
    const kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    const child = fakeChild(4245);
    const pending = runClaudeCode(base);
    child.stdout.emit("data", Buffer.alloc(33 * 1024 * 1024));
    expect(kill).toHaveBeenCalledWith(-4245, "SIGKILL");
    child.emit("close", null);
    const run = await pending;
    expect(run.stdout.length).toBe(32 * 1024 * 1024);
    expect(run.stderr).toContain("size limit");
  });

  it("bounds stderr without stopping the child", async () => {
    const child = fakeChild(4246);
    const pending = runClaudeCode(base);
    child.stderr.emit("data", Buffer.alloc(2 * 1024 * 1024, "e"));
    child.emit("close", 1);
    expect((await pending).stderr.length).toBeLessThanOrEqual(1024 * 1024);
  });

  it("removes its listeners once finished", async () => {
    const child = fakeChild(4247);
    const pending = runClaudeCode(base);
    child.emit("close", 0);
    await pending;
    expect(child.stdout.listenerCount("data")).toBe(0);
    expect(child.stderr.listenerCount("data")).toBe(0);
  });
});

describe("parseResult errors", () => {
  const key = "sk-ant-api03-" + "A1b2C3d4".repeat(6);

  it("redacts a secret in a spawn error", () => {
    const spawn_error = Object.assign(new Error(`failed with ${key}`), { code: "EACCES" });
    expect(() => parseResult({ exit_code: null, stdout: "", stderr: "", timed_out: false, spawn_error }, "claude"))
      .toThrow(expect.objectContaining({ message: expect.not.stringContaining(key) }));
  });

  it("redacts a secret in the command named by a missing binary", () => {
    const spawn_error = Object.assign(new Error("x"), { code: "ENOENT" });
    expect(() => parseResult({ exit_code: null, stdout: "", stderr: "", timed_out: false, spawn_error }, key))
      .toThrow(expect.objectContaining({ message: expect.not.stringContaining(key) }));
  });

  it("names a signal kill rather than 'exited null'", () => {
    expect(() => parseResult({ exit_code: null, stdout: "", stderr: "", timed_out: false }, "claude"))
      .toThrow(/killed by a signal/);
  });
});

describe("session id validation", () => {
  let root: string;
  const request: ChatRequest = { model: "m", messages: [{ role: "user", content: "Hi" }] };
  const reply = [{ type: "text" as const, text: "Hello" }];
  const next: ChatRequest = {
    ...request,
    messages: [...request.messages, { role: "assistant", content: reply }, { role: "user", content: "More" }],
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "tutti-cc-harden-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it.each(["--dangerously-skip-permissions", "../../etc/passwd", "/abs/path", "a b", ""])(
    "never keeps %j as a session id",
    (id) => {
      const sessions = new ClaudeCodeSessions();
      sessions.keep(request, reply, id);
      expect(sessions.take(next)).toBeUndefined();
    },
  );

  it("starts empty when the registry file carries a flag-shaped session id", () => {
    const file = join(root, "s.json");
    const sessions = new ClaudeCodeSessions({ file });
    sessions.keep(request, reply, "11111111-2222-3333-4444-555555555555");
    const stored = readFileSync(file, "utf8").replace("11111111-2222-3333-4444-555555555555", "--resume");
    writeFileSync(file, stored);
    expect(new ClaudeCodeSessions({ file }).take(next)).toBeUndefined();
  });

  it("still resumes a normal UUID session", () => {
    const sessions = new ClaudeCodeSessions();
    sessions.keep(request, reply, "11111111-2222-3333-4444-555555555555");
    expect(sessions.take(next)?.session_id).toBe("11111111-2222-3333-4444-555555555555");
  });
});

describe("runClaudeCode exit hook", () => {
  beforeEach(() => {
    spawn.mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("kills every live group when the process exits, and only those", async () => {
    const kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    const a = fakeChild(5001);
    const b = fakeChild(5002);
    const c = fakeChild(5003);
    const runs = [runClaudeCode(base), runClaudeCode(base), runClaudeCode(base)];
    c.emit("close", 0);
    process.emit("exit", 0);
    expect(kill).toHaveBeenCalledWith(-5001, "SIGKILL");
    expect(kill).toHaveBeenCalledWith(-5002, "SIGKILL");
    expect(kill).not.toHaveBeenCalledWith(-5003, "SIGKILL");
    a.emit("close", null);
    b.emit("close", null);
    await Promise.all(runs);
  });

  it("registers one exit listener however many children are spawned", async () => {
    const before = process.listenerCount("exit");
    const children = [fakeChild(5101), fakeChild(5102), fakeChild(5103)];
    const runs = children.map(() => runClaudeCode(base));
    expect(process.listenerCount("exit") - before).toBeLessThanOrEqual(1);
    const mid = process.listenerCount("exit");
    const more = fakeChild(5104);
    const run = runClaudeCode(base);
    expect(process.listenerCount("exit")).toBe(mid);
    for (const child of [...children, more]) child.emit("close", 0);
    await Promise.all([...runs, run]);
  });
});
