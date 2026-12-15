/** Rewrite `input` with `step` until it stops changing, so a tag rebuilt by a removal is removed too. */
function untilStable(input: string, step: (s: string) => string): string {
  let current = input;
  for (;;) {
    const next = step(current);
    if (next === current) return current;
    current = next;
  }
}

/**
 * Remove every tag from markup, leaving text.
 *
 * Removal repeats until nothing changes, so `<scr<script>ipt>` cannot leave a tag behind
 * by joining the pieces around a removed one. A `<` that never closes (a truncated file) is
 * dropped with the rest of the line, so no `<tag` survives as markup. `<script>` and `<style>`
 * blocks go with their contents.
 */
export function stripTags(input: string): string {
  const blocks = untilStable(input, (s) => s.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ""));
  const tags = untilStable(blocks, (s) => s.replace(/<[^<>]*>/g, ""));
  return tags.replace(/<[^>]*$/, "").replace(/</g, "");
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
