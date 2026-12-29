import { DeployManifestSchema, type DeployManifest } from "./types.js";

/**
 * Refuse a manifest whose identifiers are not safe to write into a generated
 * file. Every bundler calls this first, so a hand-built manifest gets the same
 * allowlists as one from `buildDeployManifest`.
 *
 * @param manifest - The manifest a bundler is about to render.
 * @throws {Error} naming the first offending field.
 */
export function assertSafeManifest(manifest: DeployManifest): void {
  const parsed = DeployManifestSchema.safeParse(manifest);
  if (parsed.success) return;
  const issue = parsed.error.issues[0];
  const where = issue === undefined ? "manifest" : issue.path.join(".") || "manifest";
  const why = issue === undefined ? "invalid" : issue.message;
  throw new Error(`Refusing to generate a bundle from an unsafe manifest: ${where}: ${why}`);
}
