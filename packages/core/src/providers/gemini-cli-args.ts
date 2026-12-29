/**
 * The arguments for one `gemini` call. `-m` is always passed, since without it
 * the CLI makes an extra routing call. The prompt goes on stdin; `-p` is
 * appended to stdin input, so a single space keeps headless mode on without
 * adding text.
 *
 * @param model - The model to run.
 * @param policy - Absolute path of the deny-all policy file.
 * @returns The arguments.
 */
export function buildGeminiArgs(model: string, policy: string): string[] {
  return ["-o", "json", "-m", model, "--policy", policy, "--allowed-mcp-server-names", "none", "-e", "none", "-p", " "];
}
