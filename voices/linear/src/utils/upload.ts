import { readFile, stat } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";

import type { LinearClient, LinearFetch, LinearResult } from "../client.js";
import { FILE_UPLOAD } from "../documents.js";
import { scrubSecrets } from "./errors.js";
import { FileUploadSchema } from "./schemas.js";
import { PathSanitizer } from "./sanitize.js";

/** Where upload_file may read, how much, and how to send it. */
export interface UploadContext {
  readonly client: LinearClient;
  readonly filesDir: string;
  readonly maxBytes: number;
  readonly fetch: LinearFetch;
  readonly key: string | undefined;
}

/** What a finished upload gives back. */
export interface Uploaded {
  readonly assetUrl: string;
  readonly filename: string;
  readonly contentType: string;
  readonly markdown: string;
}

const TYPES = new Map<string, string>([
  [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".gif", "image/gif"],
  [".webp", "image/webp"], [".pdf", "application/pdf"], [".txt", "text/plain"], [".md", "text/markdown"],
  [".json", "application/json"], [".csv", "text/csv"], [".log", "text/plain"], [".mp4", "video/mp4"],
  [".mov", "video/quicktime"], [".zip", "application/zip"],
]);

/** Headers the returned set may not override: they would redirect or corrupt the PUT. */
const FORBIDDEN_HEADERS = new Set(["authorization", "host", "content-length", "cookie"]);

const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });

/** Read the file if, and only if, it is a regular file inside `filesDir` and small enough. */
async function readInside(ctx: UploadContext, path: string): Promise<LinearResult<{ bytes: Buffer; name: string }>> {
  try {
    // A relative path means "inside files_dir", never "relative to wherever the process runs".
    const target = PathSanitizer.sanitize(resolve(ctx.filesDir, path), ctx.filesDir);
    PathSanitizer.assertSafe(target);
    const info = await stat(target);
    if (!info.isFile()) return fail(`"${path}" is not a regular file. Pass the path of a file saved in files_dir.`);
    if (info.size > ctx.maxBytes) return fail(`"${path}" is ${info.size} bytes, over this voice's ${ctx.maxBytes} byte upload limit. Send a smaller file, or raise max_upload_bytes (at most 100 MiB).`);
    return { ok: true, data: { bytes: await readFile(target), name: basename(target) } };
  } catch (error) {
    const traversal = error instanceof Error && error.name === "PathTraversalError";
    return fail(traversal ? `"${path}" is outside files_dir. Upload only files saved in the files_dir directory.` : `Could not read "${path}" in files_dir. Check that the file exists.`);
  }
}

/** The PUT headers: Linear's own, the type, and the cache hint Linear's docs ask for. */
function putHeaders(contentType: string, given: readonly { key: string; value: string }[]): Record<string, string> {
  const headers: Record<string, string> = { "content-type": contentType, "cache-control": "public, max-age=31536000" };
  for (const { key, value } of given) {
    if (!FORBIDDEN_HEADERS.has(key.toLowerCase())) headers[key.toLowerCase()] = value;
  }
  return headers;
}

/** PUT the bytes to the signed URL. The Linear key is never sent there. */
async function putBytes(ctx: UploadContext, target: { url: string; headers: Record<string, string> }, bytes: Buffer): Promise<LinearResult<true>> {
  if (!target.url.startsWith("https://")) return fail("Linear returned an upload address that is not https, so nothing was sent. Try again; if it persists, report it to Linear.");
  try {
    const response = await ctx.fetch(target.url, { method: "PUT", headers: target.headers, body: new Uint8Array(bytes), redirect: "error", signal: AbortSignal.timeout(60_000) });
    return response.ok ? { ok: true, data: true } : fail(`The file store refused the upload (${response.status}). Request a new upload and try again.`);
  } catch (error) {
    const reason = error instanceof Error ? scrubSecrets(error.message, ctx.key ?? "").slice(0, 120) : "the connection failed";
    return fail(`The upload did not reach the file store: ${reason}. Try again shortly.`);
  }
}

/** The markdown to paste into an issue or comment: an embed for images, a link otherwise. */
function snippet(contentType: string, filename: string, assetUrl: string): string {
  const label = filename.replace(/[[\]]/g, "");
  return contentType.startsWith("image/") ? `![${label}](${assetUrl})` : `[${label}](${assetUrl})`;
}

/**
 * Upload one file from `files_dir` to Linear.
 *
 * @param ctx - The directory, size cap, `fetch` and client.
 * @param path - The file, inside `files_dir`; a relative path is read from there.
 * @param filename - The name to show in Linear; defaults to the file's own.
 * @returns The asset URL and a markdown snippet, or the sentence to hand the model.
 */
export async function uploadFromDir(ctx: UploadContext, path: string, filename?: string): Promise<LinearResult<Uploaded>> {
  const file = await readInside(ctx, path);
  if (!file.ok) return file;
  const name = filename ?? file.data.name;
  const contentType = TYPES.get(extname(name).toLowerCase()) ?? "application/octet-stream";
  const slot = await ctx.client.graphql({ document: FILE_UPLOAD, variables: { contentType, filename: name, size: file.data.bytes.length }, what: `upload of ${name}` }, FileUploadSchema);
  if (!slot.ok) return slot;
  const target = slot.data.fileUpload.uploadFile;
  if (target === null) return fail("Linear did not grant an upload. Check the API key's user may upload files, and try again.");
  const sent = await putBytes(ctx, { url: target.uploadUrl, headers: putHeaders(contentType, target.headers) }, file.data.bytes);
  if (!sent.ok) return sent;
  return { ok: true, data: { assetUrl: target.assetUrl, filename: name, contentType, markdown: snippet(contentType, name, target.assetUrl) } };
}
