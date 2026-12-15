/** Maps a tag's lowercase name (`p`, `/p`, `w:tab`) to the text that stands in for it. */
export type TagReplacer = (name: string) => string;

const NAME_END = /[\s/>]/;

/** The lowercase tag name starting at `from` (just after `<`), keeping a leading `/`. */
function tagName(input: string, from: number): string {
  let end = from + (input[from] === "/" ? 1 : 0);
  while (end < input.length && !NAME_END.test(input.charAt(end))) end += 1;
  return input.slice(from, end).toLowerCase();
}

/**
 * Remove every tag from markup, leaving text.
 *
 * One scan over the characters, with no replace to repeat: everything from a `<` to the next
 * `>` is dropped and only characters outside tags are kept, so the output never holds a `<` and
 * removing one tag cannot join its neighbours into another (`<scr<script>ipt>` leaves `ipt>`).
 * A `<` that never closes (a truncated file) drops the rest. `<script>` and `<style>` go with
 * their contents. `stand_in` supplies text for tags that mean a break or tab.
 */
export function stripTags(input: string, stand_in: TagReplacer = () => ""): string {
  const lower = input.toLowerCase();
  let out = "";
  let i = 0;
  while (i < input.length) {
    if (input[i] !== "<") {
      out += input.charAt(i);
      i += 1;
      continue;
    }
    const name = tagName(input, i + 1);
    const close = input.indexOf(">", i);
    if (name === "script" || name === "style") {
      const shut = lower.indexOf(`</${name}`, i);
      const after = shut < 0 ? -1 : input.indexOf(">", shut);
      i = after < 0 ? input.length : after + 1;
      continue;
    }
    if (close < 0) break;
    out += stand_in(name);
    i = close + 1;
  }
  return out;
}

const ENTITIES = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"], ["nbsp", " "]]);

/**
 * Decode character references in one pass, after tags are gone. One pass means `&amp;lt;`
 * becomes the text `&lt;`, never `<`: the `&` it produced is not decoded again.
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body.startsWith("#")) {
      const code = body[1]?.toLowerCase() === "x" ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES.get(body.toLowerCase()) ?? whole;
  });
}
