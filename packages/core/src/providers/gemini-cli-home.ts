import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { BASE_INHERITED } from "./cli-env.js";

/**
 * Variables the Gemini CLI inherits: the shared base plus the project id
 * Code Assist Standard/Enterprise needs. The API-key, Vertex, Code Assist
 * endpoint and application-credential variables are deliberately absent, since
 * any of them would silently switch the CLI off the Google login.
 * `GEMINI_CLI_HOME` is also absent: the provider always sets its own.
 */
export const GEMINI_INHERITED = [...BASE_INHERITED, "GOOGLE_CLOUD_PROJECT"] as const;

/** Where the provider keeps the CLI's home when none is given: `~/.tutti/gemini-cli`. */
export function defaultGeminiHome(): string {
  return join(homedir(), ".tutti", "gemini-cli");
}

/**
 * The CLI's settings: the Google login is selected explicitly (it wins over
 * environment variables), and context files, hooks, skills, tools, MCP and
 * telemetry are all off.
 */
const SETTINGS = {
  security: { auth: { selectedType: "oauth-personal" } },
  context: { fileName: "NO_SUCH.md", includeDirectoryTree: false },
  hooksConfig: { enabled: false },
  skills: { enabled: false },
  tools: { core: [] },
  mcp: { allowed: ["__none__"] },
  general: { maxAttempts: 1 },
  privacy: { usageStatisticsEnabled: false },
};

/** Denies every tool, including ones a later CLI version adds, so none is declared to the model. */
const DENY_ALL_POLICY = `[[rule]]
toolName = "*"
decision = "deny"
priority = 999
`;

const prepared = new Set<string>();

/** The files {@link prepareGeminiHome} leaves in place. */
export interface GeminiHomeFiles {
  /** The deny-all policy passed as `--policy`. */
  policy: string;
}

/**
 * Write the CLI's settings and the deny-all policy under `<home>/.gemini`,
 * once per process per home. Each file is written to a temporary name and
 * renamed, so a concurrent CLI never reads half a file.
 *
 * @param home - The directory used as `GEMINI_CLI_HOME`, owned by this provider.
 * @returns The policy file's path.
 */
export async function prepareGeminiHome(home: string): Promise<GeminiHomeFiles> {
  const dir = join(home, ".gemini");
  const policy = join(dir, "tutti-deny-all.toml");
  if (prepared.has(home)) return { policy };
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await atomicWrite(join(dir, "settings.json"), JSON.stringify(SETTINGS, null, 2));
  await atomicWrite(policy, DENY_ALL_POLICY);
  prepared.add(home);
  return { policy };
}

async function atomicWrite(path: string, data: string): Promise<void> {
  // Random, not the pid: agents in separate containers share one home and often share a pid too.
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, data, { mode: 0o600 });
  await rename(temp, path);
}
