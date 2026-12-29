import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import { failure } from "../utils/format.js";
import { uploadFromDir, type UploadContext } from "../utils/upload.js";

const parameters = z
  .object({
    path: z.string().min(1).max(1000).describe("File to upload: a path inside the voice's files_dir (relative paths are read from there)."),
    filename: z.string().min(1).max(200).optional().describe("Name to show in Linear. Defaults to the file's own name."),
  })
  .strict();

/**
 * `upload_file`: send a file saved in `files_dir` to Linear and return its asset URL.
 *
 * @param context - The directory and size cap, or `undefined` when `files_dir` is not set.
 * @returns The tool.
 */
export function createUploadFileTool(context: UploadContext | undefined): Tool<z.infer<typeof parameters>> {
  return {
    name: "upload_file",
    description:
      "Upload a file (screenshot, PDF, log) saved in the voice's files_dir to Linear. Returns the asset URL and a ready markdown snippet (an image embed for images, a link otherwise) to put in a description or comment. The path must be inside files_dir; the bytes never pass through you.",
    parameters,
    destructive: true,
    execute: async (input) => {
      if (context === undefined) return failure("upload_file is disabled: this voice has no files_dir. Set the files_dir option to the directory other voices save downloads in.");
      const done = await uploadFromDir(context, input.path, input.filename);
      if (!done.ok) return failure(done.message);
      const { assetUrl, filename, contentType, markdown } = done.data;
      return { content: `Uploaded ${filename} (${contentType}).\nasset_url: ${assetUrl}\nmarkdown: ${markdown}` };
    },
  };
}
