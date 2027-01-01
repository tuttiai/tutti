import { createLogger } from "@tuttiai/core";

import type { DeployManifest } from "../types.js";
import { assertSafeManifest } from "../validate.js";
import { writeBundleFile } from "../write.js";

/** Port the Tutti Node server binds to inside the Daytona workspace. */
const DEFAULT_PORT = 3000;
/**
 * Version of the `tutti-ai` CLI installed into the dev container. `latest`
 * keeps the generated config stable across releases; users wanting a
 * reproducible workspace pin the constant in the emitted `devcontainer.json`.
 */
const DEFAULT_CLI_VERSION = "latest";
/**
 * Base image for the dev container. Tracks the official Microsoft TypeScript
 * + Node 22 image — same toolchain we ship in CI, so a Daytona workspace
 * matches a contributor's local sandbox.
 */
const DEFAULT_DEVCONTAINER_IMAGE =
  "mcr.microsoft.com/devcontainers/typescript-node:22";

const log = createLogger("deploy:daytona");

/**
 * Map a manifest env record to the devcontainer `containerEnv` object literal
 * (one string-string pair per declared env var). Kept separate from
 * {@link buildDevcontainer} so callers and tests can compare the env block
 * directly without parsing the full JSON.
 */
function buildContainerEnv(env: Record<string, string>): Record<string, string> {
  return { ...env };
}

/**
 * Build the `.devcontainer/devcontainer.json` file contents for a Daytona
 * workspace.
 *
 * The generated container:
 *  - Uses {@link DEFAULT_DEVCONTAINER_IMAGE} for the toolchain.
 *  - Installs the Tutti CLI at create time via `postCreateCommand`. The CLI
 *    version is pinned to {@link DEFAULT_CLI_VERSION} for reproducibility.
 *  - Forwards port {@link DEFAULT_PORT} (the Node server). Studio (4747) is
 *    not started by `daytona.sh`, so it is intentionally not forwarded.
 *  - Mirrors plaintext `manifest.env` into `containerEnv`. Secrets are NOT
 *    injected here — Daytona surfaces them through the user's local secret
 *    store and the dev container reads them at runtime.
 *
 * Pure function: same manifest in → same JSON out, no I/O. Side-effecting
 * writes happen in {@link generateDaytonaBundle}.
 */
export function buildDevcontainer(manifest: DeployManifest): string {
  assertSafeManifest(manifest);
  const config = {
    name: manifest.name,
    image: DEFAULT_DEVCONTAINER_IMAGE,
    postCreateCommand: `npm install -g tutti-ai@${DEFAULT_CLI_VERSION}`,
    forwardPorts: [DEFAULT_PORT],
    containerEnv: buildContainerEnv(manifest.env),
  };
  return JSON.stringify(config, null, 2) + "\n";
}

/**
 * Idle minutes before Daytona stops the sandbox, passed to `daytona create`
 * as `--auto-stop` (the Daytona CLI reads it in minutes).
 */
const IDLE_AUTO_STOP_MINUTES = 5;

/**
 * Build the `.daytona/snapshots.yaml` file contents.
 *
 * The file holds comments only. Hibernation is set by the
 * `daytona create --auto-stop` flag in `daytona.sh` (see
 * {@link buildDaytonaScript}), because Daytona reads the auto-stop interval
 * from the create request, not from a checked-in YAML. Daytona has no
 * auto-resume setting: a stopped sandbox is started again with
 * `daytona start`. The file is still emitted so the bundle layout is
 * unchanged.
 */
export function buildSnapshotsYaml(): string {
  const lines: string[] = [
    "# Hibernation is not configured in this file.",
    `# daytona.sh runs \`daytona create --auto-stop ${String(IDLE_AUTO_STOP_MINUTES)}\`, so Daytona`,
    `# stops the sandbox after ${String(IDLE_AUTO_STOP_MINUTES)} idle minutes. Start it again with`,
    "# `daytona start <sandbox>`.",
    "",
  ];
  return lines.join("\n");
}

/**
 * `.gitignore` for the Daytona bundle directory. Excludes the local Daytona
 * runtime state (`.daytona/state/`, `.daytona/logs/`) and any workspace-local
 * lockfile produced when the dev container materialises, while keeping the
 * checked-in config (`snapshots.yaml`, the `.devcontainer/` directory)
 * tracked.
 */
export function buildDaytonaGitignore(): string {
  const lines: string[] = [
    "# Daytona local workspace state — keep config files (snapshots.yaml,",
    "# .devcontainer/) tracked, ignore everything generated at runtime.",
    ".daytona/state/",
    ".daytona/logs/",
    ".daytona/cache/",
    "",
    "# Local env files hold real values; never track them.",
    ".env",
    ".env.*",
    "!.env.example",
    "",
  ];
  return lines.join("\n");
}

/**
 * `daytona.sh` — provisions the Daytona workspace from the bundle directory
 * and starts `tutti-ai serve` over SSH. Mirrors the modal/fly deploy.sh
 * style: `set -euo pipefail`, single user-runnable script.
 *
 * The create command sets hibernation: `--auto-stop 5` stops the sandbox
 * after 5 idle minutes. `daytona create` is the Daytona CLI's shortcut for
 * `daytona sandbox create`.
 *
 * The script assumes the user runs it from the bundle root and that the
 * Daytona CLI clones the parent folder as a workspace named after
 * `manifest.name`. If the user clones into a differently-named directory,
 * they should edit the `WORKSPACE_DIR` variable.
 */
export function buildDaytonaScript(manifest: DeployManifest): string {
  assertSafeManifest(manifest);
  const workspaceDir = `/workspaces/${manifest.name}`;
  const lines: string[] = [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    "",
    `# Create a Daytona sandbox that stops after ${String(IDLE_AUTO_STOP_MINUTES)} idle minutes,`,
    "# then SSH in and start the Tutti server.",
    "# Edit WORKSPACE_DIR if you cloned into a folder name different from the",
    "# deployment name — devcontainers mount at /workspaces/<host-folder>.",
    `WORKSPACE_DIR="${workspaceDir}"`,
    "",
    `daytona create --auto-stop ${String(IDLE_AUTO_STOP_MINUTES)}`,
    `daytona ssh -- tutti-ai serve --score "$WORKSPACE_DIR/tutti.score.ts"`,
    "",
  ];
  return lines.join("\n");
}

/**
 * Generate the full Daytona bundle (`.devcontainer/devcontainer.json`,
 * `.daytona/snapshots.yaml`, `.gitignore`, `daytona.sh`) at `outDir`,
 * creating the directory if it doesn't exist. `daytona.sh` is written
 * executable so it can be invoked directly.
 *
 * Unlike modal, Daytona reads the score file from the workspace checkout
 * (mounted at `/workspaces/<name>/tutti.score.ts`), so the score is NOT
 * copied into the bundle — the user's existing repo layout is the source
 * of truth.
 *
 * @param manifest - Resolved manifest from `buildDeployManifest`.
 * @param outDir   - Destination directory; created if it doesn't exist.
 *
 * @example
 * const manifest = await buildDeployManifest("./tutti.score.ts");
 * await generateDaytonaBundle(manifest, "./build/daytona");
 */
export async function generateDaytonaBundle(
  manifest: DeployManifest,
  outDir: string,
): Promise<void> {
  const devcontainer = buildDevcontainer(manifest);
  const script = buildDaytonaScript(manifest);

  await writeBundleFile(outDir, ".devcontainer/devcontainer.json", devcontainer);
  await writeBundleFile(outDir, ".daytona/snapshots.yaml", buildSnapshotsYaml());
  await writeBundleFile(outDir, ".gitignore", buildDaytonaGitignore());
  await writeBundleFile(outDir, "daytona.sh", script, 0o755);

  log.info(
    `Generated Daytona bundle for "${manifest.name}" at ${outDir}:\n` +
      "  - .devcontainer/devcontainer.json\n" +
      "  - .daytona/snapshots.yaml (notes only)\n" +
      "  - .gitignore\n" +
      "  - daytona.sh\n" +
      "Next: cd " + outDir + " && ./daytona.sh",
  );
}
