import { randomUUID } from "node:crypto";
import { renameSync, rmSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";

/** Suffix of the temporary file a write goes to before it is renamed into place. */
export const TEMP_SUFFIX = ".tmp";

/**
 * The path of `name` inside `dir`, refusing any name that would land anywhere else.
 *
 * `FileSessionStore` checks an id against `SESSION_ID_PATTERN` before it names a file. This
 * holds the same line where the path is built, so it still holds if the pattern is loosened.
 *
 * @param dir - The directory the file must sit in.
 * @param name - A name below it.
 * @returns The absolute path.
 * @throws {Error} When `name` is empty or absolute, or climbs out of `dir`.
 *
 * @example
 * pathInside("/state/sessions", "abc.json"); // "/state/sessions/abc.json"
 */
export function pathInside(dir: string, name: string): string {
  const root = resolve(dir);
  const target = resolve(root, name);
  if (!target.startsWith(root.endsWith(sep) ? root : root + sep)) {
    throw new Error("Refusing a session file path outside the store's directory");
  }
  return target;
}

/**
 * Write a file so a reader only ever sees the old content or the new, never
 * half of it: the data goes to a temporary file beside the target, which is
 * then renamed over it. A rename within one directory is atomic on POSIX
 * filesystems, so a crash mid-write leaves at most a stray temporary file.
 *
 * @param path - The file to write. Its directory must exist.
 * @param data - The new content.
 * @throws {Error} When the write or the rename fails. The temporary file is removed first.
 *
 * @example
 * writeFileAtomic("/state/sessions/abc.json", JSON.stringify(session));
 */
export function writeFileAtomic(path: string, data: string): void {
  const temp = `${path}.${randomUUID()}${TEMP_SUFFIX}`;
  try {
    // 0o600: a session holds a conversation, which is nobody else's to read.
    writeFileSync(temp, data, { encoding: "utf8", mode: 0o600 });
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}
