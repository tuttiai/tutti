import { readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { z } from "zod";
import { glob } from "glob";
import type { Tool } from "@tuttiai/types";
import { formatBytes, fsErrorMessage } from "../utils/format.js";
import { PathSanitizer } from "../utils/sanitize.js";

/** Most entries one listing returns, so a huge tree cannot flood the model's context. */
const MAX_ENTRIES = 1_000;

const parameters = z.object({
  path: z.string().describe("Directory path"),
  recursive: z
    .boolean()
    .default(false)
    .describe("List recursively"),
  pattern: z
    .string()
    .optional()
    .describe('Glob pattern filter e.g. "*.ts"'),
});

/** Footer naming how many entries were cut, or an empty string when none were. */
function truncationNote(total: number): string {
  return total > MAX_ENTRIES
    ? `\n  ... listing truncated: showing ${MAX_ENTRIES} of ${total} entries. Narrow the path or pattern.`
    : "";
}

async function describeMatch(dirPath: string, match: string): Promise<string> {
  try {
    const info = await stat(join(dirPath, match));
    const type = info.isDirectory() ? "dir" : "file";
    const size = info.isDirectory() ? "" : ` (${formatBytes(info.size)})`;
    return `  ${type}  ${match}${size}`;
  } catch {
    return `  ???   ${match}`;
  }
}

async function listMatches(dirPath: string, pattern: string): Promise<string> {
  const matches = await glob(pattern, { cwd: dirPath, dot: false, nodir: false });
  if (matches.length === 0) {
    return `No matches for "${pattern}" in ${dirPath}`;
  }
  const lines: string[] = [];
  for (const match of matches.sort().slice(0, MAX_ENTRIES)) {
    lines.push(await describeMatch(dirPath, match));
  }
  return `${dirPath}/\n${lines.join("\n")}${truncationNote(matches.length)}`;
}

async function listEntries(dirPath: string, recursive: boolean): Promise<string> {
  const entries = await readdir(dirPath, { withFileTypes: true, recursive });
  if (entries.length === 0) {
    return `${dirPath}/ (empty)`;
  }
  const lines: string[] = [];
  for (const entry of entries.slice(0, MAX_ENTRIES)) {
    const entryPath = join(entry.parentPath ?? dirPath, entry.name);
    const rel = relative(dirPath, entryPath);
    if (entry.isDirectory()) {
      lines.push(`  dir   ${rel}/`);
      continue;
    }
    try {
      const info = await stat(entryPath);
      lines.push(`  file  ${rel} (${formatBytes(info.size)})`);
    } catch {
      lines.push(`  file  ${rel}`);
    }
  }
  return `${dirPath}/\n${lines.join("\n")}${truncationNote(entries.length)}`;
}

export const listDirectoryTool: Tool<z.infer<typeof parameters>> = {
  name: "list_directory",
  description: "List files and directories at a given path",
  parameters,
  execute: async (input) => {
    try {
      const dirPath = PathSanitizer.sanitize(input.path);
      PathSanitizer.assertSafe(dirPath);
      const content = input.pattern
        ? await listMatches(dirPath, input.pattern)
        : await listEntries(dirPath, input.recursive);
      return { content };
    } catch (error) {
      return { content: fsErrorMessage(error, input.path), is_error: true };
    }
  },
};
