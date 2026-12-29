import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";

import { buildCliEnv } from "./cli-env.js";

/** Most stdout kept. A reply is one JSON object, so this is far above any real one. */
const MAX_STDOUT_BYTES = 32 * 1024 * 1024;
/** Most stderr kept. Only the start is used, for an error message. */
const MAX_STDERR_BYTES = 1024 * 1024;
/**
 * Children started in their own process group that have not finished. A
 * detached child no longer shares the terminal's foreground group, so Ctrl+C
 * would leave it running; the single "exit" listener below kills these.
 */
const liveChildren = new Set<ChildProcess>();
let exitHookInstalled = false;

function installExitHook(): void {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  // "exit" only: a SIGINT or SIGTERM listener would change the host's default signal behaviour.
  process.on("exit", () => {
    for (const child of liveChildren) killTree(child);
  });
}

/** How long to wait for "close" after a kill before giving up on the pipes. */
const KILL_GRACE_MS = 2_000;

/** What one CLI invocation produced. */
export interface CliRunResult {
  /** Process exit code, or `null` when it was killed by a signal. */
  exit_code: number | null;
  stdout: string;
  stderr: string;
  /** Set when the process never started, e.g. `ENOENT` for a missing binary. */
  spawn_error?: NodeJS.ErrnoException;
  /** True when the run was killed for exceeding its timeout. */
  timed_out: boolean;
  /** True when the invocation's signal stopped the run, or aborted before it started. */
  aborted?: boolean;
}

/** One invocation of a vendor CLI. */
export interface CliInvocation {
  /** Name used in the note appended when output overflows. Default `CLI`. */
  label?: string;
  command: string;
  args: string[];
  /** Written to the process's stdin, which is then closed. */
  stdin: string;
  timeout_ms: number;
  cwd: string;
  /** Kills the process when aborted. One already aborted means it is never started. */
  signal?: AbortSignal;
  /**
   * Variables set on top of the allowlisted part of the server's environment,
   * winning over it. Absent, the CLI gets only that allowlisted part, never
   * the whole of the server's environment.
   */
  env?: Readonly<Record<string, string>>;
}

/**
 * Runs a vendor CLI once. Injectable so tests never start a process.
 */
export type CliRunner = (invocation: CliInvocation) => Promise<CliRunResult>;

/**
 * Default {@link CliRunner}: spawns the CLI without a shell, feeds the
 * prompt on stdin and collects both streams. The prompt goes on stdin rather
 * than argv because a conversation can outgrow the per-argument limit.
 *
 * An aborted `signal` kills the process, so a run whose caller has gone away
 * stops spending the account's usage on a reply nobody will read.
 *
 * @param invocation - Command, arguments, stdin, limits and signal for the run.
 * @param inheritedNames - The only variables of this process the child inherits.
 * @returns The exit code and captured output. Never rejects.
 */
export function runCli(
  invocation: CliInvocation,
  inheritedNames: readonly string[],
): Promise<CliRunResult> {
  const { signal } = invocation;
  if (signal?.aborted) {
    return Promise.resolve({ exit_code: null, stdout: "", stderr: "", timed_out: false, aborted: true });
  }
  return new Promise((resolve) => {
    const child = spawn(invocation.command, invocation.args, {
      cwd: invocation.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      shell: false,
      // Own process group (POSIX), so a kill reaches grandchildren too.
      detached: process.platform !== "win32",
      // Always set: a spawn without `env` would pass the whole server environment.
      env: buildCliEnv(inheritedNames, invocation.env),
    });
    liveChildren.add(child);
    installExitHook();
    const out = new Capped(MAX_STDOUT_BYTES);
    const err = new Capped(MAX_STDERR_BYTES);
    let timed_out = false;
    let aborted = false;
    let done = false;
    let grace: NodeJS.Timeout | undefined;
    const stop = (): void => {
      killTree(child);
      grace ??= setTimeout(() => finish({}), KILL_GRACE_MS);
    };
    const timer = setTimeout(() => {
      timed_out = true;
      stop();
    }, invocation.timeout_ms);
    const onAbort = (): void => {
      aborted = true;
      stop();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const finish = (extra: Partial<CliRunResult>): void => {
      if (done) return;
      done = true;
      liveChildren.delete(child);
      clearTimeout(timer);
      clearTimeout(grace);
      signal?.removeEventListener("abort", onAbort);
      child.stdout.removeAllListeners("data");
      child.stderr.removeAllListeners("data");
      const note = out.overflowed ? `\n[${invocation.label ?? "CLI"} output exceeded the size limit and the process was stopped]` : "";
      resolve({ exit_code: null, stdout: out.text(), stderr: err.text() + note, timed_out, ...(aborted && { aborted }), ...extra });
    };
    child.stdout.on("data", (chunk: Buffer) => {
      if (!out.push(chunk)) stop();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      err.push(chunk);
    });
    child.on("error", (error: NodeJS.ErrnoException) => finish({ spawn_error: error }));
    child.on("close", (code) => finish({ exit_code: code }));
    // A child that exits before reading stdin raises EPIPE here; "close" reports it.
    child.stdin.on("error", () => undefined);
    child.stdin.end(invocation.stdin);
  });
}

/** Collects chunks up to a byte cap, dropping the rest. */
class Capped {
  overflowed = false;
  private readonly chunks: Buffer[] = [];
  private size = 0;

  constructor(private readonly cap: number) {}

  /** @returns False once the cap has been passed. */
  push(chunk: Buffer): boolean {
    const room = this.cap - this.size;
    if (chunk.length > room) {
      this.overflowed = true;
      if (room > 0) this.chunks.push(chunk.subarray(0, room));
      this.size = this.cap;
      return false;
    }
    this.chunks.push(chunk);
    this.size += chunk.length;
    return true;
  }

  text(): string {
    return Buffer.concat(this.chunks).toString("utf8");
  }
}

/** SIGKILL the child's whole process group, or just the child where there is none. */
function killTree(child: ChildProcess): void {
  try {
    if (child.pid !== undefined && process.platform !== "win32") {
      process.kill(-child.pid, "SIGKILL");
      return;
    }
  } catch {
    // The group is already gone, or was never ours: fall through to the child.
  }
  child.kill("SIGKILL");
}
