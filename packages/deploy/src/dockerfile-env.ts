import { createLogger } from "@tuttiai/core";

const log = createLogger("deploy:docker");

/**
 * Render one Dockerfile `ENV` instruction whose value Docker reads back byte
 * for byte, wherever Docker can hold the value at all.
 *
 * Inside double quotes Docker's word processing unescapes `\\`, `\"` and `\$`
 * and leaves every other backslash sequence as written, so those three
 * characters are escaped. `$` matters most: left bare, Docker expands `$HOME`
 * and `${X}` at build time. Plain values come out as `ENV KEY="value"`.
 *
 * A Dockerfile instruction ends at a line break and `ENV` has no escape for
 * one, so a real newline cannot be stored. A line feed, carriage return or tab
 * is written as the two characters `\n`, `\r` or `\t`, as it always has been,
 * because apps commonly decode that at startup (a PEM key in an env var is the
 * usual case). One warning per such variable says so.
 *
 * @param key - Env var name, already validated against the name pattern.
 * @param value - Free-text value from the manifest.
 * @returns The `ENV` instruction, without a trailing newline.
 *
 * @example
 * dockerEnvInstruction("PRICE", "$5"); // ENV PRICE="\$5"
 */
export function dockerEnvInstruction(key: string, value: string): string {
  if (/[\r\n\t]/.test(value)) {
    log.warn(
      { variable: key },
      `env ${key} contains a newline, carriage return or tab. A Dockerfile ENV cannot hold a real newline, so the value is written with \\n, \\r and \\t escapes that the app must decode at startup.`,
    );
  }
  const escaped = value.replace(/[\\"$\n\r\t]/g, (ch) => {
    switch (ch) {
      case "\n":
        return "\\n";
      case "\r":
        return "\\r";
      case "\t":
        return "\\t";
      default:
        return `\\${ch}`;
    }
  });
  return `ENV ${key}="${escaped}"`;
}
