import { rename, access, stat, cp, rm } from "node:fs/promises";
import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import { fsErrorMessage } from "../utils/format.js";
import { PathSanitizer } from "../utils/sanitize.js";

const parameters = z.object({
  source: z.string().describe("Source path"),
  destination: z.string().describe("Destination path"),
  overwrite: z
    .boolean()
    .default(false)
    .describe("Overwrite if destination exists"),
});

/**
 * An ENOENT from `rename` means the source or the destination's parent folder
 * is missing. Say which, so the caller fixes the right path.
 */
async function moveErrorMessage(
  error: unknown,
  input: { source: string; destination: string },
): Promise<string> {
  // Safe: Node attaches an optional string `code` to every fs error; Error is narrowed first.
  const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
  if (code === "ENOENT" && (await stat(input.source).catch(() => null)) !== null) {
    return (
      `Cannot move to "${input.destination}": its parent directory does not exist.\n` +
      `Create it first with create_directory.`
    );
  }
  return fsErrorMessage(error, input.source);
}

/**
 * Rename, falling back to copy-then-remove when source and destination sit on
 * different devices (`EXDEV`), where `rename` cannot work. Handles files and
 * directories. The source is removed only after the copy has succeeded.
 */
async function moveAcrossDevices(src: string, dest: string, overwrite: boolean): Promise<void> {
  try {
    await rename(src, dest);
  } catch (error) {
    // Safe: Node attaches an optional string `code` to every fs error; Error is narrowed first.
    const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
    if (code !== "EXDEV") throw error;
    await cp(src, dest, { recursive: true, force: overwrite, errorOnExist: !overwrite, verbatimSymlinks: true });
    await rm(src, { recursive: true });
  }
}

export const moveFileTool: Tool<z.infer<typeof parameters>> = {
  name: "move_file",
  description: "Move or rename a file or directory",
  parameters,
  execute: async (input) => {
    try {
      const src = PathSanitizer.sanitize(input.source);
      PathSanitizer.assertSafe(src);
      const dest = PathSanitizer.sanitize(input.destination);
      PathSanitizer.assertSafe(dest);
      if (!input.overwrite) {
        try {
          await access(dest);
          return {
            content: `Destination already exists: ${dest}. Set overwrite: true to replace.`,
            is_error: true,
          };
        } catch {
          // destination doesn't exist — safe to proceed
        }
      }
      await moveAcrossDevices(src, dest, input.overwrite);
      return { content: `Moved ${src} → ${dest}` };
    } catch (error) {
      return { content: await moveErrorMessage(error, input), is_error: true };
    }
  },
};
