import { BASE_INHERITED } from "./cli-env.js";

/** The Codex CLI version the flag list below was verified against. */
export const CODEX_CLI_PINNED_VERSION = "0.180.0";

/**
 * Variables the Codex CLI inherits: the shared base plus its login location
 * and token variables. `OPENAI_API_KEY` is deliberately absent. `CODEX_API_KEY`
 * is allowed because a user who set it chose to bill the API.
 */
export const CODEX_INHERITED = [...BASE_INHERITED, "CODEX_HOME", "CODEX_ACCESS_TOKEN", "CODEX_API_KEY"] as const;

/**
 * Everything that makes `codex exec` act as a plain model: no shell, no
 * sub-agents, no memories, no project instructions, no web search, nothing
 * written to disk. Verified against {@link CODEX_CLI_PINNED_VERSION} by
 * capturing the request (`"tools": []`). Codex has no single switch for this,
 * and a newer version may add a tool this list does not know, so re-check the
 * captured request whenever the pinned version changes.
 */
export const PLAIN_MODEL_FLAGS: readonly string[] = [
  "exec", "--json", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules",
  "--sandbox", "read-only", "--web-search", "disabled", "--no-subagents", "--no-read-memories",
  "--disable", "shell_tool", "--disable", "goals", "--disable", "view_image",
  "--disable", "image_generation", "--disable", "computer_use", "--disable", "browser_use",
  "--disable", "apps", "--disable", "plugins", "--disable", "hooks", "--disable", "memories",
  "--disable", "multi_agent_v2", "--disable", "tool_suggest", "--disable", "sleep_tool",
  "-c", "tools.experimental_request_user_input.enabled=false",
  "-c", "project_doc_max_bytes=0",
  "-c", "include_permissions_instructions=false",
  "-c", "include_environment_context=false",
  "-c", "include_apps_instructions=false",
  "-c", "include_collaboration_mode_instructions=false",
  "-c", "skills.include_instructions=false",
  "-c", "skills.bundled.enabled=false",
  "-c", 'approval_policy="never"',
];

/** The per-call files a Codex run reads. */
export interface CodexFiles {
  schema: string;
  instructions: string;
  images: readonly string[];
}

/**
 * The arguments for one `codex exec` call. The prompt goes on stdin with no
 * `-` argument, and images use `-i=<path>` because `-i` is variadic and would
 * swallow a following positional.
 *
 * @param model - The model to run.
 * @param files - Absolute paths of the per-call files.
 * @returns The arguments.
 */
export function buildCodexArgs(model: string, files: CodexFiles): string[] {
  return [
    ...PLAIN_MODEL_FLAGS,
    "-m", model,
    "--output-schema", files.schema,
    // A JSON string is a valid TOML basic string, so a path with quotes or backslashes stays one value.
    "-c", `model_instructions_file=${JSON.stringify(files.instructions)}`,
    ...files.images.map((path) => `-i=${path}`),
  ];
}
