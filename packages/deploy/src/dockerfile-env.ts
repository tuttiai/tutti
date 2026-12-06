/**
 * Render one Dockerfile `ENV` instruction whose value Docker reads back byte
 * for byte.
 *
 * Inside double quotes Docker's word processing unescapes `\\`, `\"` and `\$`
 * and leaves every other backslash sequence as written, so those three
 * characters are escaped and nothing else is touched. `$` matters most: left
 * bare, Docker expands `$HOME` and `${X}` at build time. Plain values come out
 * as `ENV KEY="value"`, the same as before the escaping was added.
 *
 * A Dockerfile instruction ends at a line break and `ENV` has no escape for
 * one (a backslash before the break joins the lines and drops the break, and
 * `\n` stays a backslash and an `n`). A value with a line break cannot be
 * stored faithfully, so it is refused instead of silently changed.
 *
 * @param key - Env var name, already validated against the name pattern.
 * @param value - Free-text value from the manifest.
 * @returns The `ENV` instruction, without a trailing newline.
 * @throws {Error} When `value` contains a carriage return or a line feed.
 *
 * @example
 * dockerEnvInstruction("PRICE", "$5"); // ENV PRICE="\$5"
 */
export function dockerEnvInstruction(key: string, value: string): string {
  if (/[\r\n]/.test(value)) {
    throw new Error(
      `env ${key} contains a line break, which a Dockerfile ENV instruction cannot hold. ` +
        "Put the text in a file the agent reads, or pass it at run time with `docker run -e`.",
    );
  }
  const escaped = value.replace(/[\\"$]/g, (ch) => `\\${ch}`);
  return `ENV ${key}="${escaped}"`;
}
