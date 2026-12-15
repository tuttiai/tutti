import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { PathSanitizer } from "./sanitize.js";

/** Outcome of saving a download: where it went, or why it did not. */
export type SaveResult = { ok: true; path: string } | { ok: false; message: string };

/** A name that is safe as one path segment: no separators, no leading dots, no control characters. */
export function safeFileName(name: string | undefined): string {
  const base = (name ?? "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+/, "").slice(0, 100);
  return base === "" ? "file" : base;
}

/**
 * Save a download as `<files_dir>/slack/<file id>-<name>` so another voice can pick it up by path
 * without the bytes passing through the model.
 *
 * The target is checked with PathSanitizer against `files_dir` (traversal and symlinks out of it
 * are refused) and created exclusively, so nothing is overwritten and a planted symlink is not
 * followed. A repeat download of the same file finds the first copy and reuses it. Never throws.
 */
export async function saveToFilesDir(filesDir: string, id: string, name: string | undefined, bytes: Uint8Array): Promise<SaveResult> {
  const dir = join(filesDir, "slack");
  const target = join(dir, `${id}-${safeFileName(name)}`);
  try {
    PathSanitizer.sanitize(target, filesDir);
    PathSanitizer.assertSafe(target);
    await mkdir(dir, { recursive: true });
    PathSanitizer.sanitize(target, filesDir);
    try {
      await writeFile(target, bytes, { flag: "wx" });
    } catch (error) {
      const exists = error instanceof Error && "code" in error && error.code === "EEXIST";
      if (!exists) throw error;
      const info = await stat(target);
      if (info.size !== bytes.byteLength) {
        return { ok: false, message: `A different file is already saved at ${target}, so this download was not saved. Remove it from files_dir and try again.` };
      }
    }
    return { ok: true, path: target };
  } catch (error) {
    const traversal = error instanceof Error && error.name === "PathTraversalError";
    return { ok: false, message: traversal ? "files_dir resolves outside itself (a symbolic link?), so nothing was saved. Fix the files_dir directory." : "Could not save into files_dir. Check that the directory exists and is writable." };
  }
}
