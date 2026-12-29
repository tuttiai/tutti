/**
 * The provider `start.ts` builds from `TUTTI_PROVIDER`.
 *
 * | Value | Provider | Credential it reads |
 * |---|---|---|
 * | absent or `anthropic` | `AnthropicProvider` | `ANTHROPIC_API_KEY` |
 * | `openai` | `OpenAIProvider` | `OPENAI_API_KEY` |
 * | `gemini` | `GeminiProvider` | `GEMINI_API_KEY` |
 * | `claude-code` | `ClaudeCodeProvider` | none: the `claude` CLI's own login, e.g. `CLAUDE_CODE_OAUTH_TOKEN` |
 * | `codex-cli` | `CodexCliProvider` | none: the `codex` CLI's own login in `CODEX_HOME` |
 * | `gemini-cli` | `GeminiCliProvider` | none: the `gemini` CLI's Google login in `TUTTI_GEMINI_CLI_HOME` |
 *
 * `claude-code` needs the CLI in the image; build it with
 * `--build-arg CLAUDE_CODE_VERSION=<version>`. With a usable `TUTTI_STATE_DIR`
 * it keeps its session registry there, and runs the CLI with
 * `CLAUDE_CONFIG_DIR=<dir>/claude` unless that variable is already set, so
 * the CLI's sessions survive a restart too.
 *
 * `codex-cli` needs `--build-arg CODEX_VERSION=<version>`. A ChatGPT login is
 * single-use, so share one `CODEX_HOME` (a volume) rather than copying it.
 * With a usable `TUTTI_STATE_DIR` and no `CODEX_HOME` set, it uses `<dir>/codex`.
 *
 * `gemini-cli` needs `--build-arg GEMINI_CLI_VERSION=<version>`. Google's terms
 * forbid driving the CLI's login from third-party software and may suspend the
 * account; see `GeminiCliProvider`. Its home is `TUTTI_GEMINI_CLI_HOME`, else
 * `<dir>/gemini-cli`, else the provider's default.
 */

import {
  AnthropicProvider,
  ClaudeCodeProvider,
  CodexCliProvider,
  GeminiCliProvider,
  GeminiProvider,
  OpenAIProvider,
} from "@tuttiai/core";
import type { ClaudeCodeProviderOptions, CodexCliProviderOptions, GeminiCliProviderOptions } from "@tuttiai/core";
import type { LLMProvider } from "@tuttiai/types";

import type { ReadVariable } from "./start-env.js";
import type { StartStatePaths } from "./start-state.js";

/** The values `TUTTI_PROVIDER` accepts. */
export const START_PROVIDERS = ["anthropic", "openai", "gemini", "claude-code", "codex-cli", "gemini-cli"] as const;

/**
 * Build the server's provider from the value of `TUTTI_PROVIDER`.
 *
 * @param name - The variable's value, or `undefined` when it is unset.
 * @param state - `TUTTI_STATE_DIR`'s paths, or `undefined` when it is unset or unusable.
 * @param read - Reads one variable; used for `CLAUDE_CONFIG_DIR`. Default reads nothing.
 * @returns A provider instance.
 * @throws {Error} When the name is not one of {@link START_PROVIDERS}.
 */
export function buildStartProvider(
  name: string | undefined,
  state?: StartStatePaths,
  read: ReadVariable = () => undefined,
): LLMProvider {
  switch (name ?? "anthropic") {
    case "anthropic":
      return new AnthropicProvider();
    case "openai":
      return new OpenAIProvider();
    case "gemini":
      return new GeminiProvider();
    case "claude-code":
      return new ClaudeCodeProvider(startClaudeCodeOptions(state, read));
    case "codex-cli":
      return new CodexCliProvider(startCodexCliOptions(state, read));
    case "gemini-cli":
      return new GeminiCliProvider(startGeminiCliOptions(state, read));
    default:
      throw new Error(
        `Unknown provider "${name ?? ""}".\n` +
          `Set TUTTI_PROVIDER to one of: ${START_PROVIDERS.join(", ")}`,
      );
  }
}

/**
 * The Claude Code provider's options for a state directory.
 *
 * @param state - The usable state paths, or `undefined` to keep everything as before.
 * @param read - Reads one variable; used for `CLAUDE_CONFIG_DIR`.
 * @returns The registry file and, unless `CLAUDE_CONFIG_DIR` is already set, the CLI's config directory.
 *
 * @example
 * const options = startClaudeCodeOptions(state, (key) => SecretsManager.optional(key));
 */
export function startClaudeCodeOptions(
  state: StartStatePaths | undefined,
  read: ReadVariable,
): ClaudeCodeProviderOptions {
  if (state === undefined) return {};
  const inherited = read("CLAUDE_CONFIG_DIR")?.trim() ?? "";
  return {
    sessions_file: state.claude_code_sessions,
    // A CLAUDE_CONFIG_DIR someone set on purpose wins over the state directory.
    ...(inherited === "" && { config_dir: state.claude_config }),
  };
}

/**
 * The Codex CLI provider's options for a state directory.
 *
 * @param state - The usable state paths, or `undefined` to leave the CLI's own default.
 * @param read - Reads one variable; used for `CODEX_HOME`.
 * @returns `codex_home` set to `<state>/codex`, unless `CODEX_HOME` is already set.
 */
export function startCodexCliOptions(
  state: StartStatePaths | undefined,
  read: ReadVariable,
): CodexCliProviderOptions {
  if (state === undefined) return {};
  // A CODEX_HOME someone set on purpose (a shared login volume) wins over the state directory.
  return (read("CODEX_HOME")?.trim() ?? "") === "" ? { codex_home: state.codex_home } : {};
}

/**
 * The Gemini CLI provider's options.
 *
 * @param state - The usable state paths, or `undefined`.
 * @param read - Reads one variable; used for `TUTTI_GEMINI_CLI_HOME`.
 * @returns `home` from `TUTTI_GEMINI_CLI_HOME`, else `<state>/gemini-cli`, else nothing (the provider's default).
 */
export function startGeminiCliOptions(
  state: StartStatePaths | undefined,
  read: ReadVariable,
): GeminiCliProviderOptions {
  const named = read("TUTTI_GEMINI_CLI_HOME")?.trim() ?? "";
  if (named !== "") return { home: named };
  return state === undefined ? {} : { home: state.gemini_cli_home };
}
