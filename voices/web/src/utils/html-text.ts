import { parseHTML } from "linkedom";

/** Elements whose contents are never visible page text. */
const HIDDEN = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD"]);

/** Elements that start and end a line, so neighbouring words are not run together. */
const BLOCK = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DD", "DIV", "DL", "DT", "FIELDSET", "FIGCAPTION",
  "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HR", "LI", "MAIN",
  "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "TR", "UL",
]);

/** The subset of a DOM node this walk reads. */
interface DomNode {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<DomNode>;
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

function collect(node: DomNode, out: string[]): void {
  if (node.nodeType === TEXT_NODE) {
    out.push(node.textContent ?? "");
    return;
  }
  if (node.nodeType !== ELEMENT_NODE || HIDDEN.has(node.nodeName)) return;
  if (node.nodeName === "BR") {
    out.push("\n");
    return;
  }
  const block = BLOCK.has(node.nodeName);
  if (block) out.push("\n");
  // Table cells sit on one line, so a space keeps their words apart.
  if (node.nodeName === "TD" || node.nodeName === "TH") out.push(" ");
  for (const child of Array.from(node.childNodes)) collect(child, out);
  if (block) out.push("\n");
}

/**
 * Convert an HTML string to plain text.
 *
 * Scripts, styles and other non-visible elements are dropped. Block elements
 * and `<br>` become line breaks, because `textContent` alone joins the last
 * word of one paragraph to the first of the next.
 *
 * @param html - An HTML document or fragment.
 * @returns Readable text with collapsed whitespace.
 */
export function htmlToText(html: string): string {
  const { document } = parseHTML(html);
  const root: DomNode | null = document.body ?? document.documentElement;
  if (!root) return "";
  const parts: string[] = [];
  collect(root, parts);
  return parts
    .join("")
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
