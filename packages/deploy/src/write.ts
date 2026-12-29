import { constants } from "node:fs";
import { lstat, mkdir, open } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

/**
 * Write one bundle file at `relPath` inside `outDir`, and nothing outside it.
 *
 * The destination must resolve inside `outDir`, no directory below `outDir`
 * on the way to it may be a symlink, and the file itself is opened with
 * `O_NOFOLLOW` so a symlink planted at its name is refused rather than
 * written through. The mode is applied to the open handle, not the path.
 *
 * @param outDir  - Bundle directory (created when missing).
 * @param relPath - File path relative to `outDir`, e.g. `.devcontainer/devcontainer.json`.
 * @param content - File contents.
 * @param mode    - Optional permission bits, e.g. `0o755` for scripts.
 * @throws {Error} when the destination escapes `outDir` or crosses a symlink.
 */
export async function writeBundleFile(
  outDir: string,
  relPath: string,
  content: string | Uint8Array,
  mode?: number,
): Promise<void> {
  const base = resolve(outDir);
  const target = resolve(base, relPath);
  const rel = relative(base, target);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`Refusing to write "${relPath}": it resolves outside the bundle directory.`);
  }

  await mkdir(base, { recursive: true });
  let dir = base;
  const parts = rel.split(sep);
  for (const part of parts.slice(0, -1)) {
    dir = resolve(dir, part);
    await mkdir(dir, { recursive: true });
    await refuseSymlink(dir);
  }
  await refuseSymlink(target);

  // O_NOFOLLOW is undefined on Windows; the lstat above is the check there.
  const flags =
    constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0);
  const handle = await open(target, flags, 0o666);
  try {
    await handle.writeFile(content);
    if (mode !== undefined) await handle.chmod(mode);
  } finally {
    await handle.close();
  }
}

async function refuseSymlink(path: string): Promise<void> {
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink()) {
      throw new Error(`Refusing to write through a symlink: ${path}`);
    }
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "ENOENT") return;
    throw err;
  }
}
