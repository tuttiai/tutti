import { basename } from "node:path";
import { assertSafeUrl } from "../utils/url-guard.js";
import { safeFetch } from "../utils/safe-fetch.js";
import { FETCH_TIMEOUT_MS, MAX_DOCUMENT_BYTES, readBodyCapped } from "../utils/limits.js";
import { stripUrlCredentials } from "../utils/redact.js";
import type { LoadedSource } from "./file.js";

/**
 * Fetch a document over HTTP(S). Rejects private/loopback hosts and
 * non-http(s) schemes via {@link assertSafeUrl}, gives up after
 * {@link FETCH_TIMEOUT_MS} and refuses bodies over {@link MAX_DOCUMENT_BYTES}.
 */
export async function loadFromUrl(url: string): Promise<LoadedSource> {
  const parsed = assertSafeUrl(url);
  const shown = stripUrlCredentials(parsed.href);

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Timed out after ${FETCH_TIMEOUT_MS / 1000}s fetching ${shown}`));
  }, FETCH_TIMEOUT_MS);
  try {
    const response = await safeFetch(parsed, {
      headers: { "User-Agent": "tuttiai-rag/0.1" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error("HTTP " + response.status + " fetching " + shown);
    }

    const contentLength = Number(response.headers.get("content-length") ?? "0");
    if (contentLength > MAX_DOCUMENT_BYTES) {
      throw new Error(
        "Remote document too large: " + contentLength + " bytes (max " + MAX_DOCUMENT_BYTES + ")",
      );
    }

    const buffer = await readBodyCapped(response);
    const mime = response.headers.get("content-type")?.split(";")[0]?.trim();
    const filename = basename(parsed.pathname) || parsed.hostname;
    return { buffer, filename, mime_type: mime };
  } finally {
    clearTimeout(timer);
  }
}
