import { mkdir, stat } from "node:fs/promises";
import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import { fsErrorMessage } from "../utils/format.js";
import { PathSanitizer } from "../utils/sanitize.js";

const parameters = z.object({
  path: z.string().describe("Directory path to create"),
});

export const createDirectoryTool: Tool<z.infer<typeof parameters>> = {
  name: "create_directory",
  description: "Create a directory (and parent directories if needed)",
  parameters,
  execute: async (input) => {
    try {
      const dirPath = PathSanitizer.sanitize(input.path);
      PathSanitizer.assertSafe(dirPath);
      const existing = await stat(dirPath).catch(() => null);
      if (existing?.isDirectory()) {
        return { content: `Directory already exists: ${dirPath}` };
      }
      if (existing) {
        return {
          content: `"${dirPath}" already exists and is a file, not a directory.\nChoose a different name.`,
          is_error: true,
        };
      }
      await mkdir(dirPath, { recursive: true });
      return { content: `Created directory: ${dirPath}` };
    } catch (error) {
      return { content: fsErrorMessage(error, input.path), is_error: true };
    }
  },
};
