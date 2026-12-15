/**
 * A `JSON.stringify` replacer that leaves out a tool result's `media`. The
 * router sizes and classifies a request by its text; base64 would swamp the
 * size and fill the classifier's prompt with noise.
 *
 * @param key - The property being serialised.
 * @param value - Its value.
 * @returns The value, or `undefined` for `media`.
 */
export function skipMedia(key: string, value: unknown): unknown {
  return key === "media" ? undefined : value;
}
