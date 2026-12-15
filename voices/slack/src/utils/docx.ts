import { inflateRawSync } from "node:zlib";

/** Entries a .docx may hold before it is refused. A real one has a few dozen. */
const MAX_ENTRIES = 2000;

/** Largest `word/document.xml` inflated, so a zip bomb stops here. */
export const MAX_DOCX_XML_BYTES = 8 * 1024 * 1024;

/** Outcome of reading a .docx. */
export type DocxResult = { ok: true; text: string } | { ok: false; reason: string };

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

/** Find the end-of-central-directory record, searching back through a possible zip comment. */
function findEocd(buf: Buffer): number {
  const floor = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= floor; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) return i;
  }
  return -1;
}

/** Locate one entry in the central directory: its method, compressed size and local header offset. */
function findEntry(buf: Buffer, name: string): { method: number; size: number; offset: number } | "limit" | undefined {
  const eocd = findEocd(buf);
  if (eocd < 0) return undefined;
  const count = buf.readUInt16LE(eocd + 10);
  if (count > MAX_ENTRIES) return "limit";
  let pos = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n += 1) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== CENTRAL_SIG) return undefined;
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    if (buf.toString("utf8", pos + 46, pos + 46 + nameLen) === name) {
      return { method: buf.readUInt16LE(pos + 10), size: buf.readUInt32LE(pos + 20), offset: buf.readUInt32LE(pos + 42) };
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return undefined;
}

const ENTITIES = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"]]);

/** Turn WordprocessingML into plain text: paragraphs become lines, tabs and breaks survive, tags go. */
function xmlToText(xml: string): string {
  return xml
    .replace(/<w:tab\s*\/>/g, "\t")
    .replace(/<w:(?:br|cr)\s*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
      if (body.startsWith("#")) {
        const code = body[1]?.toLowerCase() === "x" ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      }
      return ENTITIES.get(body.toLowerCase()) ?? whole;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extract the plain text of a .docx without a dependency.
 *
 * A .docx is a zip; the text is in `word/document.xml`. The central directory is read, that one
 * entry is inflated with a hard output cap (so a zip bomb stops at {@link MAX_DOCX_XML_BYTES}
 * whatever its header claims), and the markup is stripped. Never throws.
 */
export function extractDocxText(bytes: Uint8Array): DocxResult {
  try {
    const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const entry = findEntry(buf, "word/document.xml");
    if (entry === "limit") return { ok: false, reason: "the archive has too many entries to be a normal document" };
    if (entry === undefined) return { ok: false, reason: "it is not a Word document (no word/document.xml)" };
    if (entry.offset + 30 > buf.length || buf.readUInt32LE(entry.offset) !== LOCAL_SIG) return { ok: false, reason: "the archive is damaged" };
    const start = entry.offset + 30 + buf.readUInt16LE(entry.offset + 26) + buf.readUInt16LE(entry.offset + 28);
    const raw = buf.subarray(start, start + entry.size);
    if (entry.method === 0) {
      if (raw.length > MAX_DOCX_XML_BYTES) return { ok: false, reason: "its text is too large to read safely" };
      return { ok: true, text: xmlToText(raw.toString("utf8")) };
    }
    if (entry.method !== 8) return { ok: false, reason: "it uses an unsupported compression method" };
    const xml = inflateRawSync(raw, { maxOutputLength: MAX_DOCX_XML_BYTES });
    return { ok: true, text: xmlToText(xml.toString("utf8")) };
  } catch {
    return { ok: false, reason: "it is damaged, or its text is too large to read safely" };
  }
}
