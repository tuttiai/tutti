import { writeFile, appendFile, stat, rename, realpath, chmod, unlink } from "node:fs/promises";
import { dirname, basename, join } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import { formatBytes, fsErrorMessage } from "../utils/format.js";
import { PathSanitizer } from "../utils/sanitize.js";

const parameters = z.object({
  path: z.string().describe("Absolute or relative file path"),
  content: z.string().describe("Content to write"),
  append: z
    .boolean()
    .default(false)
    .describe("If true, append instead of overwrite"),
});

/** Resolve a symlink so the rename replaces the file it points at, not the link. */
async function resolveTarget(filePath: string): Promise<string> {
  return realpath(filePath).catch(() => filePath);
}

/**
 * Overwrite a file by writing a sibling temp file and renaming it into place.
 * A failure part way (disk full, process killed) leaves the original intact
 * rather than truncated, and the temp file is removed.
 */
async function replaceFile(filePath: string, content: string): Promise<void> {
  const target = await resolveTarget(filePath);
  const temp = join(dirname(target), `.${basename(target)}.${randomUUID()}.tmp`);
  const existing = await stat(target).catch(() => null);
  try {
    await writeFile(temp, content, "utf-8");
    if (existing) await chmod(temp, existing.mode & 0o7777);
    await rename(temp, target);
  } catch (error) {
    await unlink(temp).catch(() => undefined);
    throw error;
  }
}

export const writeFileTool: Tool<z.infer<typeof parameters>> = {
  name: "write_file",
  description: "Write content to a file, creating it if it doesn't exist",
  parameters,
  execute: async (input) => {
    try {
      const filePath = PathSanitizer.sanitize(input.path);
      PathSanitizer.assertSafe(filePath);
      if (input.append) {
        await appendFile(filePath, input.content, "utf-8");
      } else {
        await replaceFile(filePath, input.content);
      }
      const info = await stat(filePath);
      const action = input.append ? "Appended to" : "Wrote";
      return {
        content: `${action} ${filePath} (${formatBytes(info.size)})`,
      };
    } catch (error) {
      return { content: fsErrorMessage(error, input.path), is_error: true };
    }
  },
};
