import { readFile, readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { z } from "zod";
import { glob } from "glob";
import type { Tool } from "@tuttiai/types";
import { fsErrorMessage } from "../utils/format.js";
import { looksBinary } from "../utils/binary.js";
import { PathSanitizer } from "../utils/sanitize.js";

/** Files larger than this are skipped, matching the cap `read_file` applies. */
const MAX_FILE_BYTES = 10_000_000;

/** Most matching lines returned, so a common pattern cannot flood the model's context. */
const MAX_MATCH_LINES = 500;

const parameters = z.object({
  directory: z.string().describe("Directory to search in"),
  pattern: z.string().describe("Text to search for"),
  file_pattern: z
    .string()
    .optional()
    .describe('Glob to filter files e.g. "*.ts"'),
  case_sensitive: z
    .boolean()
    .default(false)
    .describe("Case-sensitive search"),
});

async function collectFiles(dir: string, filePattern?: string): Promise<string[]> {
  if (filePattern) {
    const matches = await glob(filePattern, { cwd: dir, nodir: true });
    return matches.map((m) => join(dir, m));
  }
  const files: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  for (const entry of entries) {
    if (entry.isFile()) {
      files.push(join(entry.parentPath ?? dir, entry.name));
    }
  }
  return files;
}

/**
 * Matching lines of one file, as `  N: text`. Binary, oversized and unreadable
 * files yield none.
 */
async function matchingLines(filePath: string, regex: RegExp, limit: number): Promise<string[]> {
  try {
    if ((await stat(filePath)).size > MAX_FILE_BYTES) return [];
    const buffer = await readFile(filePath);
    if (looksBinary(buffer)) return [];
    const matches: string[] = [];
    const lines = buffer.toString("utf-8").split("\n");
    for (let i = 0; i < lines.length && matches.length < limit; i++) {
      const line = lines.at(i);
      if (line !== undefined && regex.test(line)) matches.push(`  ${i + 1}: ${line}`);
    }
    return matches;
  } catch {
    return [];
  }
}

export const searchFilesTool: Tool<z.infer<typeof parameters>> = {
  name: "search_files",
  description: "Search for files containing a specific text pattern",
  parameters,
  execute: async (input) => {
    let dirPath: string;
    try {
      dirPath = PathSanitizer.sanitize(input.directory);
      PathSanitizer.assertSafe(dirPath);
    } catch (error) {
      return { content: fsErrorMessage(error, input.directory), is_error: true };
    }

    try {
      await stat(dirPath);
    } catch (error) {
      return { content: fsErrorMessage(error, dirPath), is_error: true };
    }

    try {
      const files = await collectFiles(dirPath, input.file_pattern);
      const flags = input.case_sensitive ? "" : "i";
      // eslint-disable-next-line security/detect-non-literal-regexp -- pattern from validated tool input
      const regex = new RegExp(input.pattern, flags);

      const results: string[] = [];
      let matchCount = 0;
      for (const filePath of files) {
        if (matchCount >= MAX_MATCH_LINES) break;
        const matches = await matchingLines(filePath, regex, MAX_MATCH_LINES - matchCount);
        if (matches.length > 0) {
          matchCount += matches.length;
          results.push(`${relative(dirPath, filePath)}\n${matches.join("\n")}`);
        }
      }

      if (results.length === 0) {
        return { content: `No matches for "${input.pattern}" in ${dirPath}` };
      }
      const note =
        matchCount >= MAX_MATCH_LINES
          ? `\n\n[results truncated at ${MAX_MATCH_LINES} matching lines: narrow the pattern or directory]`
          : "";
      return { content: results.join("\n\n") + note };
    } catch (error) {
      return { content: fsErrorMessage(error, dirPath), is_error: true };
    }
  },
};
