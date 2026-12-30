/**
 * Atomic file writes for the server's state stores, a local copy of the
 * helper `@tuttiai/core` keeps unexported for `FileSessionStore`.
 *
 * @module
 */

import { randomUUID } from "node:crypto";
import { readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

/** Suffix of the temporary file a write goes to before it is renamed into place. */
export const TEMP_SUFFIX = ".tmp";

/**
 * The path of `name` inside `dir`, refusing any name that would land anywhere else.
 *
 * Every store checks an id against a strict pattern before it names a file. This holds the same
 * line where the path is built, so it still holds if a pattern is loosened or a caller forgets.
 *
 * @param dir - The directory the file must sit in.
 * @param name - A name below it, which may be nested (`<session>/<turn>.json`).
 * @returns The absolute path.
 * @throws {Error} When `name` is empty or absolute, or climbs out of `dir`.
 */
export function pathInside(dir: string, name: string): string {
  const root = resolve(dir);
  const target = resolve(root, name);
  if (!target.startsWith(root.endsWith(sep) ? root : root + sep)) {
    throw new Error("Refusing a state file path outside its store's directory");
  }
  return target;
}

/**
 * Write a file so a reader only ever sees the old content or the new: the
 * data goes to a temporary file beside the target, which is then renamed
 * over it. A crash mid-write leaves at most a stray temporary file.
 *
 * @param path - The file to write. Its directory must exist.
 * @param data - The new content.
 * @throws {Error} When the write or the rename fails. The temporary file is removed first.
 */
export function writeFileAtomic(path: string, data: string): void {
  const temp = `${path}.${randomUUID()}${TEMP_SUFFIX}`;
  try {
    // 0o600: approvals and checkpoints hold tool arguments, which are nobody else's to read.
    writeFileSync(temp, data, { encoding: "utf8", mode: 0o600 });
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

/**
 * Remove the temporary files an interrupted write left in a directory.
 *
 * @param dir - The directory to clean. Only its own entries are looked at.
 */
export function removeStrayTemps(dir: string): void {
  for (const name of readdirSync(dir)) {
    if (name.endsWith(TEMP_SUFFIX)) rmSync(join(dir, name), { force: true });
  }
}

/**
 * Run synchronous file work as a promise, so a store method rejects rather
 * than throws.
 *
 * @param work - The work.
 * @returns Its result, or a rejection with what it threw as an `Error`.
 */
export function attempt<T>(work: () => T): Promise<T> {
  try {
    return Promise.resolve(work());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(describeError(error)));
  }
}

/**
 * The message of an unknown thrown value, for a log line.
 *
 * @param error - Anything caught.
 * @returns Its message, never its stack or a file's content.
 */
export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
