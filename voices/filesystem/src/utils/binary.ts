/** How many leading bytes are inspected when deciding whether a file is binary. */
const SNIFF_BYTES = 8_000;

/**
 * Whether a buffer looks like binary data rather than text.
 *
 * A NUL byte never appears in UTF-8 text, so one in the first few kilobytes
 * is a reliable signal. Decoding such a file as UTF-8 yields replacement
 * characters that waste the model's context and cannot be turned back.
 */
export function looksBinary(buffer: Buffer): boolean {
  return buffer.subarray(0, SNIFF_BYTES).includes(0);
}
