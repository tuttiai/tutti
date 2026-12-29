/** Most bytes read from one response body. A larger body is cut, not buffered whole. */
export const MAX_BODY_BYTES = 5_000_000;

const UTF8 = "utf-8";

/** Charset named by a `Content-Type` header, or `null` when it names none. */
function charsetFromHeader(contentType: string | null): string | null {
  const match = /charset\s*=\s*["']?([^\s;"']+)/i.exec(contentType ?? "");
  return match?.[1]?.toLowerCase() ?? null;
}

/** Charset declared by a `<meta>` tag in the first kilobyte of an HTML document. */
function charsetFromMeta(bytes: Uint8Array): string | null {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  const match = /<meta[^>]+charset\s*=\s*["']?([^\s;"'>/]+)/i.exec(head);
  return match?.[1]?.toLowerCase() ?? null;
}

/** A decoder for `label`, or a UTF-8 one when the label is missing or unknown. */
function decoderFor(label: string | null): TextDecoder {
  try {
    return new TextDecoder(label ?? UTF8);
  } catch {
    return new TextDecoder(UTF8);
  }
}

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    // Stops the transfer when the cap was reached before the body ended.
    await reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks).subarray(0, maxBytes);
}

/**
 * Read a response body as text, honouring the declared charset and a size cap.
 *
 * `Response.text()` always decodes as UTF-8 and buffers the whole body, which
 * garbles Latin-1 and similar pages and lets a huge response exhaust memory.
 * The charset comes from the `Content-Type` header, then (for HTML) a `<meta>`
 * tag, and falls back to UTF-8.
 *
 * @param response - The fetch response to read.
 * @param maxBytes - Body bytes to read before cutting the rest off.
 * @returns The decoded text.
 */
export async function readBodyText(response: Response, maxBytes = MAX_BODY_BYTES): Promise<string> {
  const bytes = await readCapped(response, maxBytes);
  const contentType = response.headers.get("content-type");
  const isHtml = (contentType ?? "").toLowerCase().includes("html");
  const label = charsetFromHeader(contentType) ?? (isHtml ? charsetFromMeta(bytes) : null);
  return decoderFor(label).decode(bytes);
}
