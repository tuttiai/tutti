import type { SlackFileLike } from "../client.js";

/** How `get_file` presents a file to the model. */
export type FileKind =
  | { kind: "image"; media_type: "image/png" | "image/jpeg" | "image/gif" | "image/webp" }
  | { kind: "pdf" }
  | { kind: "docx" }
  | { kind: "text"; html: boolean }
  | { kind: "other" };

const IMAGES = new Map<string, "image/png" | "image/jpeg" | "image/gif" | "image/webp">([
  ["image/png", "image/png"],
  ["image/jpeg", "image/jpeg"],
  ["image/jpg", "image/jpeg"],
  ["image/gif", "image/gif"],
  ["image/webp", "image/webp"],
]);

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Slack filetypes that are text whatever mimetype they carry: snippets, posts, data files. */
const TEXT_FILETYPES = new Set(["text", "csv", "json", "markdown", "md", "post", "space", "log", "yaml", "xml", "javascript", "typescript", "python", "sql", "shell", "diff", "html"]);

const TEXT_MIMETYPES = new Set(["application/json", "application/xml", "application/x-yaml", "application/yaml", "application/csv"]);

/** Decide how to present a file, from what Slack says it is. Unknown types are `other`. */
export function classifyFile(file: SlackFileLike): FileKind {
  const mime = (file.mimetype ?? "").toLowerCase().split(";")[0]?.trim() ?? "";
  const filetype = (file.filetype ?? "").toLowerCase();
  const image = IMAGES.get(mime);
  if (image !== undefined) return { kind: "image", media_type: image };
  if (mime === "application/pdf" || filetype === "pdf") return { kind: "pdf" };
  if (mime === DOCX || filetype === "docx") return { kind: "docx" };
  if (mime === "text/html" || filetype === "html" || filetype === "space" || filetype === "post") return { kind: "text", html: true };
  if (mime.startsWith("text/") || TEXT_MIMETYPES.has(mime) || TEXT_FILETYPES.has(filetype)) return { kind: "text", html: false };
  return { kind: "other" };
}

/** Whether the bytes begin the way a file of this kind must, so a login page named .png is not shown as an image. */
export function matchesMagic(kind: FileKind, bytes: Uint8Array): boolean {
  const starts = (...sig: number[]): boolean => sig.every((b, i) => bytes[i] === b);
  switch (kind.kind) {
    case "image":
      if (kind.media_type === "image/png") return starts(0x89, 0x50, 0x4e, 0x47);
      if (kind.media_type === "image/jpeg") return starts(0xff, 0xd8, 0xff);
      if (kind.media_type === "image/gif") return starts(0x47, 0x49, 0x46, 0x38);
      return starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    case "pdf":
      return starts(0x25, 0x50, 0x44, 0x46);
    case "docx":
      return starts(0x50, 0x4b, 0x03, 0x04);
    default:
      return true;
  }
}
