import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Tool } from "@tuttiai/types";
import { fsErrorMessage } from "../utils/format.js";
import { looksBinary } from "../utils/binary.js";
import { PathSanitizer } from "../utils/sanitize.js";

const parameters = z.object({
  path: z.string().describe("Absolute or relative file path"),
  encoding: z
    .enum(["utf-8", "base64"])
    .default("utf-8")
    .describe("File encoding"),
});

export const readFileTool: Tool<z.infer<typeof parameters>> = {
  name: "read_file",
  description: "Read the contents of a file",
  parameters,
  execute: async (input) => {
    try {
      const filePath = PathSanitizer.sanitize(input.path);
      PathSanitizer.assertSafe(filePath);
      await PathSanitizer.assertMaxSize(filePath);
      const buffer = await readFile(filePath);
      if (input.encoding === "base64") return { content: buffer.toString("base64") };
      if (looksBinary(buffer)) {
        return {
          content:
            `"${input.path}" is a binary file and cannot be read as text.\n` +
            `Call read_file again with encoding: "base64" to get its bytes.`,
          is_error: true,
        };
      }
      return { content: buffer.toString("utf-8") };
    } catch (error) {
      return { content: fsErrorMessage(error, input.path), is_error: true };
    }
  },
};
