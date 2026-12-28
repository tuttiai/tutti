import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A fresh private directory for one CLI call. */
export interface CliWorkdir {
  /** Empty, so no project file (AGENTS.md, a config) can be found from the CLI's working directory. */
  cwd: string;
  /** Write a per-call file (system prompt, schema, image) outside `cwd`. @returns Its absolute path. */
  write(name: string, data: string | Buffer): Promise<string>;
}

/**
 * Run `fn` with a private temp directory that is removed afterwards, even when
 * the call fails. The working directory is a separate empty folder inside it,
 * so the CLI never starts in a project and never sees the per-call files by
 * relative path.
 *
 * @param fn - The call to make.
 * @returns Whatever `fn` returns.
 */
export async function withCliWorkdir<T>(fn: (dir: CliWorkdir) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), "tutti-cli-"));
  try {
    const cwd = join(root, "cwd");
    const files = join(root, "files");
    await mkdir(cwd, { mode: 0o700 });
    await mkdir(files, { mode: 0o700 });
    return await fn({
      cwd,
      write: async (name, data) => {
        const path = join(files, name);
        await writeFile(path, data, { mode: 0o600 });
        return path;
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
