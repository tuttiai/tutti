import type { SlackFileLike } from "../client.js";
import { formatBytes, truncate } from "./format.js";

/** Most files listed for one message; Slack itself allows ten per message. */
const MAX_LISTED = 10;

/** One file as a single line: id, name, type and size, which is all the agent needs to choose. */
export function formatFileLine(file: SlackFileLike): string {
  const name = truncate(file.name ?? file.title ?? "unnamed", 100);
  const type = file.mimetype ?? file.filetype ?? "unknown type";
  const size = typeof file.size === "number" ? `, ${formatBytes(file.size)}` : "";
  return `  - ${file.id} · ${name} (${type}${size})`;
}

/**
 * Lines naming a message's attachments, or an empty string for a message with none.
 * The ids are what `get_file` takes, so a model reading a thread knows what it can fetch.
 */
export function renderFiles(files: readonly SlackFileLike[] | undefined): string {
  if (files === undefined || files.length === 0) return "";
  const listed = files.slice(0, MAX_LISTED).map(formatFileLine);
  const more = files.length > MAX_LISTED ? [`  (+${String(files.length - MAX_LISTED)} more not listed)`] : [];
  return `\nAttachments (use get_file with the id):\n${[...listed, ...more].join("\n")}`;
}
