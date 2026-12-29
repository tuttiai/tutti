import { createLogger } from "@tuttiai/core";

import { dockerEnvInstruction } from "../dockerfile-env.js";
import { HEALTH_PATH_PATTERN, type DeployManifest } from "../types.js";
import { assertSafeManifest } from "../validate.js";
import { writeBundleFile } from "../write.js";

/**
 * Default container port the bundled `@tuttiai/server` binds to. Exposed and
 * health-checked by every artefact this module generates.
 */
const DEFAULT_PORT = 3000;
/** Health-check timeout — short enough to surface a stuck container quickly. */
const HEALTHCHECK_TIMEOUT_SECONDS = 5;
const HEALTHCHECK_RETRIES = 3;

const log = createLogger("deploy:docker");

/**
 * Convert a manifest memory string (e.g. `"512mb"`, `"1gb"`) into the
 * megabyte integer Node's `--max-old-space-size` flag expects. The schema
 * already validated the shape, so the regex is total.
 *
 * Returns `undefined` when `memory` is unset so callers can skip emitting
 * NODE_OPTIONS entirely.
 */
function memoryToMaxOldSpaceMb(memory: string | undefined): number | undefined {
  if (memory === undefined) return undefined;
  const match = /^(\d+)(mb|gb)$/i.exec(memory);
  if (!match) return undefined;
  const [, rawValue, rawUnit] = match;
  if (rawValue === undefined || rawUnit === undefined) return undefined;
  const n = Number(rawValue);
  return rawUnit.toLowerCase() === "gb" ? n * 1024 : n;
}

/**
 * Return the manifest's health check path, refusing one that is not a plain
 * URL path. Schema validation already enforces this; the check covers callers
 * that build a manifest by hand.
 */
function safeHealthPath(manifest: DeployManifest): string {
  const path = manifest.healthCheck.path;
  if (!HEALTH_PATH_PATTERN.test(path)) {
    throw new Error(
      `healthCheck.path "${path}" is not a plain URL path. Spaces, quotes, backslash, backtick and $ are not allowed.`,
    );
  }
  return path;
}

/**
 * Render one compose `environment:` entry. A value with a character outside a
 * conservative set is emitted as a double-quoted YAML scalar (JSON is valid
 * YAML) so a newline cannot start a new key, and `$` is doubled so compose
 * does not interpolate it.
 */
function composeEntry(key: string, value: string): string {
  // A plain scalar ending in ":" reads as a mapping key, so it is quoted too.
  if (/^[A-Za-z0-9_./:@%+,=-]*$/.test(value) && !value.endsWith(":")) {
    return `      - ${key}=${value}`;
  }
  const escaped = value.replace(/\$/g, "$$$$");
  // YAML treats NEL, LS and PS as line breaks inside a quoted scalar; JSON does not escape them.
  const quoted = JSON.stringify(`${key}=${escaped}`).replace(
    /[\u0085\u2028\u2029]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return `      - ${quoted}`;
}

/**
 * Build the Dockerfile that ships the `@tuttiai/server` runtime. Customised
 * per manifest: `EXPOSE`/health URL pin to the manifest port and path, the
 * health-check interval comes from `manifest.healthCheck.intervalSeconds`,
 * declared env vars become `ENV` directives, and `manifest.scale.memory`
 * (when set) caps Node's heap via `NODE_OPTIONS=--max-old-space-size=...`.
 */
export function buildDockerfile(manifest: DeployManifest): string {
  assertSafeManifest(manifest);
  const port = DEFAULT_PORT;
  const interval = manifest.healthCheck.intervalSeconds;
  const path = safeHealthPath(manifest);
  const heapMb = memoryToMaxOldSpaceMb(manifest.scale.memory);

  const envLines: string[] = [];
  for (const [key, value] of Object.entries(manifest.env)) {
    // Quoted and escaped so Docker reads the value back unchanged.
    envLines.push(dockerEnvInstruction(key, value));
  }
  if (heapMb !== undefined) {
    envLines.push(`ENV NODE_OPTIONS=--max-old-space-size=${String(heapMb)}`);
  }

  const envBlock = envLines.length > 0 ? envLines.join("\n") + "\n" : "";

  return [
    "FROM node:20-alpine",
    "WORKDIR /app",
    "COPY package*.json ./",
    "RUN npm ci --omit=dev",
    "COPY . .",
    `EXPOSE ${String(port)}`,
    envBlock.trimEnd(),
    `HEALTHCHECK --interval=${String(interval)}s --timeout=${String(HEALTHCHECK_TIMEOUT_SECONDS)}s --retries=${String(HEALTHCHECK_RETRIES)} \\`,
    `  CMD wget -qO- 'http://localhost:${String(port)}${path}' || exit 1`,
    'CMD ["node", "dist/server.js"]',
    "",
  ]
    .filter((line, idx, arr) => !(line === "" && idx > 0 && arr[idx - 1] === ""))
    .join("\n");
}

/**
 * Static `.dockerignore` — the same for every deployment. Keeps secrets,
 * tests, and dev-only tooling out of the build context.
 */
export function buildDockerignore(): string {
  return [
    "node_modules",
    ".env",
    ".env.*",
    "*.test.ts",
    ".tutti/",
    "",
  ].join("\n");
}

/**
 * Render docker-compose `environment:` entries. Plaintext env vars become
 * `KEY=value`; secrets become `KEY=${KEY}` so `docker compose` reads them
 * from the surrounding shell or `.env` file rather than committing values.
 */
function buildComposeEnv(manifest: DeployManifest): string[] {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(manifest.env)) {
    lines.push(composeEntry(key, value));
  }
  for (const secret of manifest.secrets) {
    lines.push(`      - ${secret}=\${${secret}}`);
  }
  return lines;
}

/**
 * Build a `docker-compose.yml` for local testing. The agent service always
 * runs; postgres / redis are only included when `manifest.services` flagged
 * them (set by `buildDeployManifest` from the score's memory/durable config).
 *
 * Postgres data is persisted in a named volume so `docker compose down` does
 * not wipe it; redis runs ephemeral.
 */
export function buildDockerCompose(manifest: DeployManifest): string {
  assertSafeManifest(manifest);
  const port = DEFAULT_PORT;
  const healthPath = safeHealthPath(manifest);
  const envLines = buildComposeEnv(manifest);
  const dependsOn: string[] = [];
  if (manifest.services.postgres) dependsOn.push("postgres");
  if (manifest.services.redis) dependsOn.push("redis");

  const lines: string[] = [];
  lines.push("services:");
  lines.push("  agent:");
  lines.push("    build: .");
  lines.push(`    container_name: ${manifest.name}`);
  lines.push("    ports:");
  lines.push(`      - "${String(port)}:${String(port)}"`);
  if (envLines.length > 0) {
    lines.push("    environment:");
    lines.push(...envLines);
  }
  lines.push("    healthcheck:");
  lines.push(
    `      test: ["CMD", "wget", "-qO-", ${JSON.stringify(`http://localhost:${String(port)}${healthPath}`.replace(/\$/g, "$$$$"))}]`,
  );
  lines.push(`      interval: ${String(manifest.healthCheck.intervalSeconds)}s`);
  lines.push(`      timeout: ${String(HEALTHCHECK_TIMEOUT_SECONDS)}s`);
  lines.push(`      retries: ${String(HEALTHCHECK_RETRIES)}`);
  if (dependsOn.length > 0) {
    lines.push("    depends_on:");
    for (const dep of dependsOn) lines.push(`      - ${dep}`);
  }

  if (manifest.services.postgres) {
    lines.push("  postgres:");
    lines.push("    image: postgres:16-alpine");
    lines.push("    environment:");
    lines.push("      - POSTGRES_USER=tutti");
    lines.push("      - POSTGRES_PASSWORD=tutti");
    lines.push("      - POSTGRES_DB=tutti");
    lines.push("    volumes:");
    lines.push("      - postgres-data:/var/lib/postgresql/data");
  }

  if (manifest.services.redis) {
    lines.push("  redis:");
    lines.push("    image: redis:7-alpine");
  }

  if (manifest.services.postgres) {
    lines.push("");
    lines.push("volumes:");
    lines.push("  postgres-data:");
  }

  lines.push("");
  return lines.join("\n");
}

/**
 * Build the registry push script. `REGISTRY` and `VERSION` are
 * caller-overridable via the environment so the same script works for
 * staging and prod; `NAME` is baked in from the manifest because changing it
 * would break the deployment identity.
 *
 * The smoke-test step (`docker run --rm ... npm test`) deliberately runs the
 * built image — catches a broken bundle before the push goes out.
 */
export function buildDeployScript(manifest: DeployManifest): string {
  assertSafeManifest(manifest);
  const name = manifest.name;
  return [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    "",
    'REGISTRY="${REGISTRY:-docker.io/your-org}"',
    `NAME="${name}"`,
    'VERSION="${VERSION:-latest}"',
    "",
    'IMAGE="$REGISTRY/$NAME:$VERSION"',
    "",
    'echo "Building $IMAGE"',
    'docker build -t "$IMAGE" .',
    "",
    'echo "Smoke-testing $IMAGE"',
    'docker run --rm "$IMAGE" npm test',
    "",
    'echo "Pushing $IMAGE"',
    'docker push "$IMAGE"',
    "",
  ].join("\n");
}

/**
 * Generate the full Docker bundle (`Dockerfile`, `.dockerignore`,
 * `docker-compose.yml`, `deploy.sh`) at `outDir`, creating the directory if
 * it doesn't exist. `deploy.sh` is written executable so it can be invoked
 * directly.
 *
 * Logs a summary of every file written and the recommended next steps via
 * the standard Tutti pino logger.
 *
 * @param manifest - Resolved manifest from {@link buildDeployManifest}.
 * @param outDir   - Destination directory for the generated files.
 *
 * @example
 * const manifest = await buildDeployManifest("./tutti.score.ts");
 * await generateDockerBundle(manifest, "./build/docker");
 */
export async function generateDockerBundle(
  manifest: DeployManifest,
  outDir: string,
): Promise<void> {
  const files: Array<{ name: string; content: string; executable?: boolean }> = [
    { name: "Dockerfile", content: buildDockerfile(manifest) },
    { name: ".dockerignore", content: buildDockerignore() },
    { name: "docker-compose.yml", content: buildDockerCompose(manifest) },
    { name: "deploy.sh", content: buildDeployScript(manifest), executable: true },
  ];

  for (const file of files) {
    await writeBundleFile(outDir, file.name, file.content, file.executable === true ? 0o755 : undefined);
  }

  const summary = [
    `Generated Docker bundle for "${manifest.name}" at ${outDir}:`,
    ...files.map((f) => `  - ${f.name}`),
    "",
    "Next steps:",
    `  1. cd ${outDir}`,
    `  2. docker compose up           # local test`,
    `  3. ./deploy.sh                  # build, smoke-test, push`,
  ].join("\n");

  log.info(summary);
}
