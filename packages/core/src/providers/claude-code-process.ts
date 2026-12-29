import { INHERITED } from "./claude-code-env.js";
import { runCli } from "./cli-process.js";
import type { CliInvocation, CliRunResult, CliRunner } from "./cli-process.js";

/** What one `claude -p` invocation produced. */
export type ClaudeCodeRunResult = CliRunResult;

/** One invocation of the Claude Code CLI. */
export type ClaudeCodeInvocation = CliInvocation;

/**
 * Runs the Claude Code CLI once. Injectable so tests never start a process.
 */
export type ClaudeCodeRunner = CliRunner;

/**
 * Default {@link ClaudeCodeRunner}: {@link runCli} with the Claude Code
 * environment allowlist. The prompt goes on stdin, the process runs in its own
 * group, and an aborted `signal` kills it.
 *
 * @param invocation - Command, arguments, stdin, limits and signal for the run.
 * @returns The exit code and captured output. Never rejects.
 */
export function runClaudeCode(invocation: ClaudeCodeInvocation): Promise<ClaudeCodeRunResult> {
  return runCli({ label: "Claude Code", ...invocation }, INHERITED);
}
