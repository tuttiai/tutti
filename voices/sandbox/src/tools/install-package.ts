import { z } from "zod";
import type { Tool, ToolResult } from "@tuttiai/types";
import { execute } from "../executor.js";
import type { SessionSandbox } from "../sandbox.js";
import { redactPaths } from "../utils/sanitize.js";

/** Regex: a package name must be printable and not contain shell meta-characters. */
const SAFE_NAME_RE = /^[a-zA-Z0-9@_./-]+$/;

/** One name segment: no leading dot, so it can never be read as a path. */
const SEGMENT_RE = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/;

/** A version after the final `@`: no slash, so it cannot name a repository. */
const VERSION_RE = /^[a-zA-Z0-9_.-]+$/;


/** Fix hint that ends every install_package error. */
const INSTALL_ERROR_HINT =
  "Check the package name is spelt correctly and is allowed in this sandbox.";

const parameters = z.object({
  name: z
    .string()
    .min(1)
    .describe("Package name to install (e.g. 'lodash', 'numpy')"),
  manager: z
    .enum(["npm", "pip"])
    .default("npm")
    .describe("Package manager to use (default npm)"),
});

type InstallInput = z.infer<typeof parameters>;

/** Options for the install_package tool. */
export interface InstallPackageOptions {
  /**
   * Allowlist of permitted package names. When set, any name not in
   * the list is rejected before the install command runs.
   * When `undefined`, all packages are allowed.
   */
  allowedPackages?: string[];
  /** Install timeout in ms. Default: 60 000 (60 s). */
  timeout_ms?: number;
}

/**
 * Create the `install_package` tool.
 *
 * @param sandbox - Session sandbox whose root becomes the install prefix.
 * @param opts    - Allowlist and timeout configuration.
 */
export function createInstallPackageTool(
  sandbox: SessionSandbox,
  opts: InstallPackageOptions = {},
): Tool<InstallInput> {
  const allowed = opts.allowedPackages
    ? new Set(opts.allowedPackages)
    : undefined;

  const timeoutMs = opts.timeout_ms ?? 60_000;

  return {
    name: "install_package",
    description:
      "Install a package into the sandbox. " +
      "Uses npm or pip. Installed into the sandbox directory only.",
    parameters,
    execute: async (input): Promise<ToolResult> => {
      try {
        // Checked before the allowlist, so no list can let an unsafe name through.
        const reason = invalidNameReason(input.name);
        if (reason) {
          return {
            content: `Invalid package name "${input.name}": ${reason}\n` + INSTALL_ERROR_HINT,
            is_error: true,
          };
        }

        // Allowlist check.
        if (allowed && !allowed.has(input.name)) {
          return {
            content:
              `Package "${input.name}" is not in the allowed list. ` +
              "Permitted packages: " + [...allowed].join(", "),
            is_error: true,
          };
        }

        const cmd =
          input.manager === "pip"
            ? `pip install --target "${sandbox.root}" ${input.name}`
            : `npm install --prefix "${sandbox.root}" ${input.name}`;

        const start = Date.now();
        const result = await execute(cmd, "bash", {
          timeout_ms: timeoutMs,
          working_dir: sandbox.root,
        });

        if (result.exit_code !== 0) {
          return {
            content:
              `Failed to install ${input.name} via ${input.manager}:\n` +
              redactPaths(result.stderr, sandbox.root) +
              "\n" +
              INSTALL_ERROR_HINT,
            is_error: true,
          };
        }

        // Try to extract the installed version from stdout.
        const version = extractVersion(result.stdout, input.name) ?? "unknown";

        return {
          content: JSON.stringify({
            package: input.name,
            version,
            duration_ms: Date.now() - start,
          }),
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const content = "Install failed: " + redactPaths(message, sandbox.root);
        return { content: content + "\n" + INSTALL_ERROR_HINT, is_error: true };
      }
    },
  };
}

/**
 * Why `name` must not reach npm or pip, or `undefined` when it is safe.
 *
 * The name goes unquoted into a bash command line, so it must hold no shell
 * meta-characters, and it must not be read as an option (a leading "-") or as
 * a local path outside the sandbox (a leading "/" or any "..").
 */
function invalidNameReason(name: string): string | undefined {
  if (!SAFE_NAME_RE.test(name)) {
    return "must contain only alphanumeric characters, @, _, ., /, and -.";
  }
  if (name.startsWith("-") || name.startsWith("/") || name.includes("..")) {
    return 'must not start with "-", be an absolute path or contain "..".';
  }
  // `owner/repo` is a GitHub install for npm and `./dir` a local folder for
  // both managers, so only a registry name, with an optional scope, passes.
  if (!isRegistryName(name)) {
    return "must be a registry package name, optionally scoped and versioned, not a path or repository.";
  }
  return undefined;
}

/** Whether `name` is `[@scope/]name[@version]` with no path or repository form. */
function isRegistryName(name: string): boolean {
  const scoped = name.startsWith("@");
  const at = name.indexOf("@", 1);
  const base = at === -1 ? name : name.slice(0, at);
  if (at !== -1 && !VERSION_RE.test(name.slice(at + 1))) return false;
  const parts = (scoped ? base.slice(1) : base).split("/");
  const expected = scoped ? 2 : 1;
  return parts.length === expected && parts.every((p) => SEGMENT_RE.test(p));
}

/**
 * Best-effort version extraction from npm/pip install output.
 */
function extractVersion(stdout: string, name: string): string | undefined {
  // npm: "added 1 package" or "+ lodash@4.17.21"
  // eslint-disable-next-line security/detect-non-literal-regexp -- pattern built from escaped package name
  const npmMatch = new RegExp("\\+\\s*" + escapeRegExp(name) + "@([^\\s]+)").exec(stdout);
  if (npmMatch?.[1]) return npmMatch[1];

  // pip: "Successfully installed numpy-1.24.0"
  // eslint-disable-next-line security/detect-non-literal-regexp -- pattern built from escaped package name
  const pipMatch = new RegExp("Successfully installed.*?" + escapeRegExp(name) + "-([^\\s,]+)").exec(stdout);
  if (pipMatch?.[1]) return pipMatch[1];

  return undefined;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
