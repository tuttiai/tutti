/** Largest document, in bytes, that ingestion will read from a file or a URL. */
export const MAX_DOCUMENT_BYTES = 25_000_000;

/** Longest a remote document may take to arrive, headers and body together. */
export const FETCH_TIMEOUT_MS = 30_000;

/** Error for a document over {@link MAX_DOCUMENT_BYTES}. */
function tooLarge(what: string, detail: string): Error {
  return new Error(`${what} too large: ${detail} (max ${MAX_DOCUMENT_BYTES} bytes)`);
}

/** Refuse a local file whose size is over {@link MAX_DOCUMENT_BYTES}. */
export function assertFileSize(size: number): void {
  if (size > MAX_DOCUMENT_BYTES) throw tooLarge("Local document", `${size} bytes`);
}

/**
 * Read a response body, stopping as soon as it passes {@link MAX_DOCUMENT_BYTES}.
 *
 * `Content-Length` may be absent or wrong, and `arrayBuffer()` buffers the
 * whole body before anything can be checked, so the cap is enforced while
 * streaming and the connection is dropped at the limit.
 *
 * @throws {Error} When the body is larger than the cap.
 */
export async function readBodyCapped(response: Response): Promise<Buffer> {
  const body = response.body;
  if (body === null || body === undefined) {
    const whole = await response.arrayBuffer();
    if (whole.byteLength > MAX_DOCUMENT_BYTES) throw tooLarge("Remote document", "exceeded size cap after download");
    return Buffer.from(whole);
  }
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_DOCUMENT_BYTES) {
        await reader.cancel();
        throw tooLarge("Remote document", "exceeded size cap while downloading");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(parts, total);
}
