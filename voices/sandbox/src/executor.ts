/**
 * Core code execution engine.
 *
 * Spawns a child process per language, enforces a wall-clock timeout,
 * and sanitises the output.
 */

import { spawn, execFileSync } from "node:child_process";
import { writeFile, unlink, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

import { childEnv } from "./utils/child-env.js";
import { boundedCollector, killTree, OWN_GROUP } from "./utils/process-group.js";
import { stripAnsi, truncateOutput, redactPaths } from "./utils/sanitize.js";

/**
 * Resolve the tsx binary path. Prefers the locally-installed version
 * (fast) over npx (slow cold-start in CI).
 */
let tsxBin: string | undefined;
function resolveTsx(): [string, string[]] {
  if (tsxBin === undefined) {
    try {
      tsxBin = execFileSync("which", ["tsx"], { encoding: "utf-8" }).trim();
    } catch {
      try {
        // npm/pnpm puts binaries in node_modules/.bin which is on PATH
        // when running via npm scripts, but not in raw shells.
        tsxBin = execFileSync("npx", ["which", "tsx"], { encoding: "utf-8" }).trim();
      } catch {
        tsxBin = "";
      }
    }
  }
  if (tsxBin) return [tsxBin, ["--no-cache"]];
  return ["npx", ["tsx", "--no-cache"]];
}

/** Supported execution languages. */
export type Language = "typescript" | "python" | "bash";

/** Options for {@link execute}. */
export interface ExecOptions {
  /** Wall-clock timeout in ms. Default: 30 000 (30 s). */
  timeout_ms?: number;
  /**
   * Extra environment variables for the child process. It inherits only an
   * allowlist of this process's variables (see `utils/child-env.ts`), so
   * anything else a snippet needs must be passed here.
   */
  env?: Record<string, string>;
  /** Working directory for the child process. */
  working_dir?: string;
}

/** Result of a code execution. */
export interface ExecResult {
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
  /**
   * `true` if stdout or stderr was over 10 KB, so its middle was left out
   * and only its start and end kept.
   */
  truncated: boolean;
}

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Build the spawn command and arguments for a given language.
 *
 * For TypeScript and Python the code is written to a temp file so
 * that multi-line scripts, imports, and shebangs work reliably.
 *
 * @returns `[command, args, tempFile?]` — caller must clean up the
 *          temp file when provided.
 */
async function buildCommand(
  code: string,
  language: Language,
): Promise<[string, string[], string | undefined]> {
  switch (language) {
    case "typescript": {
      const dir = await mkdtemp(join(tmpdir(), "tutti-ts-"));
      // Use .mts so tsx treats the file as ESM (enables top-level await).
      const file = join(dir, randomUUID() + ".mts");
      await writeFile(file, code, "utf-8");
      const [bin, args] = resolveTsx();
      return [bin, [...args, file], file];
    }
    case "python": {
      const dir = await mkdtemp(join(tmpdir(), "tutti-py-"));
      const file = join(dir, randomUUID() + ".py");
      await writeFile(file, code, "utf-8");
      return ["python3", [file], file];
    }
    case "bash":
      return ["/bin/bash", ["-c", code], undefined];
  }
}

/** Append why the process was stopped, if it was. */
function killNote(stderr: string, timedOut: boolean, overflowed: boolean, timeoutMs: number): string {
  const note = timedOut
    ? `Process killed after ${timeoutMs}ms timeout`
    : overflowed
      ? "Process killed: output limit exceeded"
      : "";
  return note ? stderr + (stderr ? "\n" : "") + note : stderr;
}

/**
 * Execute a code snippet in a sandboxed child process.
 *
 * @param code     - Source code to execute.
 * @param language - Target runtime.
 * @param options  - Timeout, env overrides, and working directory.
 * @returns A structured result with stdout, stderr, exit code, and
 *          timing information.
 */
export async function execute(
  code: string,
  language: Language,
  options: ExecOptions = {},
): Promise<ExecResult> {
  const timeoutMs = options.timeout_ms ?? DEFAULT_TIMEOUT_MS;
  const [cmd, args, tempFile] = await buildCommand(code, language);

  const cwd = options.working_dir ?? tmpdir();

  const start = Date.now();

  return new Promise<ExecResult>((resolve) => {
    let killed = false;
    let overflowed = false;
    const child = spawn(cmd, args, {
      cwd,
      env: childEnv(options.env),
      stdio: ["ignore", "pipe", "pipe"],
      detached: OWN_GROUP, // own process group, so a timeout can kill the whole tree
      timeout: 0,
    });

    // A process that prints forever would otherwise fill memory before the timeout.
    const stop = (): void => {
      overflowed = true;
      killTree(child);
    };
    const out = boundedCollector(stop);
    const err = boundedCollector(stop);
    child.stdout.on("data", out.push);
    child.stderr.on("data", err.push);

    const timer = setTimeout(() => {
      killed = true;
      killTree(child);
    }, timeoutMs);

    child.on("close", (exitCode) => {
      clearTimeout(timer);

      const rawStdout = stripAnsi(Buffer.concat(out.chunks).toString("utf-8"));
      const rawStderr = stripAnsi(Buffer.concat(err.chunks).toString("utf-8"));

      const [stdout, stdoutTrunc] = truncateOutput(rawStdout);
      const [stderr, stderrTrunc] = truncateOutput(rawStderr);

      const safeStdout = redactPaths(stdout, cwd);
      const safeStderr = redactPaths(stderr, cwd);

      if (tempFile) void unlink(tempFile).catch(() => {});

      resolve({
        stdout: safeStdout,
        stderr: killNote(safeStderr, killed, overflowed, timeoutMs),
        exit_code: killed || overflowed ? 137 : (exitCode ?? 1),
        duration_ms: Date.now() - start,
        truncated: stdoutTrunc || stderrTrunc || overflowed,
      });
    });

    // Handle spawn failures (e.g. command not found).
    child.on("error", (err) => {
      clearTimeout(timer);
      if (tempFile) void unlink(tempFile).catch(() => {});

      resolve({
        stdout: "",
        stderr: redactPaths(err.message, cwd),
        exit_code: 127,
        duration_ms: Date.now() - start,
        truncated: false,
      });
    });
  });
}
