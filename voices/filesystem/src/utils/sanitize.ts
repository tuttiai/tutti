import { lstatSync, readlinkSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export class PathTraversalError extends Error {
  public readonly code = "PATH_TRAVERSAL";
  constructor(public readonly path: string, message?: string) {
    super(message ?? `Path traversal detected: "${path}" is not allowed.`);
    this.name = "PathTraversalError";
  }
}

/** Paths a tool may never touch. A leading `~` means the home directory. */
const DANGEROUS_PATHS = [
  "/etc/passwd",
  "/etc/shadow",
  "/etc/hosts",
  "/etc/master.passwd",
  "/etc/sudoers",
  "/etc/sudoers.d",
  "/var/run/docker.sock",
  "/root/.ssh",
  "~/.ssh",
  "~/.aws",
  "~/.gnupg",
  "/proc",
  "/sys",
  "/dev",
];

/** Expand a leading `~` to the home directory, as a shell would. */
function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return path;
}

/** Whether `child` is `parent` or sits inside it, judged by path segments. */
function isWithin(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

/** Most symbolic links followed while resolving one path, which bounds a link cycle. */
const MAX_LINK_HOPS = 40;

/** Whether anything, including a dangling symlink, sits at `path`. */
function lexists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve symlinks for the part of the path that exists, then append the part
 * that does not. A write to a new file inside a symlinked directory is judged
 * by where the directory really is, and a dangling symlink is judged by the
 * place it points at, because a write through it creates that target.
 */
function resolveReal(absolute: string, hops = 0): string {
  if (hops > MAX_LINK_HOPS) throw new PathTraversalError(absolute, "Too many symbolic links: " + absolute);
  let existing = absolute;
  let rest = "";
  while (!lexists(existing)) {
    const parent = resolve(existing, "..");
    if (parent === existing) return absolute;
    rest = rest === "" ? existing.slice(parent.length + 1) : join(existing.slice(parent.length + 1), rest);
    existing = parent;
  }
  try {
    const real = realpathSync(existing);
    return rest === "" ? real : join(real, rest);
  } catch (error) {
    if (!lstatSync(existing).isSymbolicLink()) throw error;
    const target = resolve(realpathSync(dirname(existing)), readlinkSync(existing));
    return resolveReal(rest === "" ? target : join(target, rest), hops + 1);
  }
}

/** Refuse a path holding a NUL byte, which no filesystem accepts and some checks truncate at. */
function assertNoNul(path: string): void {
  if (path.includes("\0")) throw new PathTraversalError(path.replaceAll("\0", "\\0"), "Path contains a NUL byte.");
}

export class PathSanitizer {
  static sanitize(inputPath: string, baseDir?: string): string {
    assertNoNul(inputPath);
    const resolved = resolve(expandHome(inputPath));
    if (baseDir) {
      const resolvedBase = resolve(expandHome(baseDir));
      const inside =
        isWithin(resolvedBase, resolved) && isWithin(resolveReal(resolvedBase), resolveReal(resolved));
      if (!inside) {
        throw new PathTraversalError(inputPath, "Path traversal detected: must stay within " + resolvedBase);
      }
    }
    return resolved;
  }

  static assertSafe(filePath: string): void {
    assertNoNul(filePath);
    const resolved = resolve(expandHome(filePath));
    const real = resolveReal(resolved);
    for (const d of DANGEROUS_PATHS) {
      const target = resolve(expandHome(d));
      if (isWithin(target, resolved) || isWithin(resolveReal(target), real)) {
        throw new PathTraversalError(filePath, "Access to system path not allowed: " + d);
      }
    }
  }

  static async assertMaxSize(
    filePath: string,
    maxBytes = 10_000_000,
  ): Promise<void> {
    const { stat } = await import("node:fs/promises");
    const stats = await stat(filePath);
    if (stats.size > maxBytes) {
      throw new Error(
        "File too large: " + stats.size + " bytes (max: " + maxBytes + ")",
      );
    }
  }
}
