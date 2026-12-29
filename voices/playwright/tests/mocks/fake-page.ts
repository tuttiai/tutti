import { vi } from "vitest";

/** One element the fake page knows about, standing in for a node of the old HTML fixture. */
export interface FakeElement {
  tag: string;
  text: string;
  attrs: Record<string, string>;
}

/** The page the old integration tests loaded from a local HTTP server. */
export const FIXTURE_ELEMENTS = new Map<string, FakeElement[]>([
  ["#heading", [{ tag: "h1", text: "Hello Tutti", attrs: { id: "heading" } }]],
  ["p.info", [{ tag: "p", text: "This is a test page.", attrs: { class: "info" } }]],
  ["h1, p.info", [
    { tag: "h1", text: "Hello Tutti", attrs: { id: "heading" } },
    { tag: "p", text: "This is a test page.", attrs: { class: "info" } },
  ]],
  ["#link", [{ tag: "a", text: "Visit Tutti", attrs: { id: "link", href: "https://tutti-ai.com" } }]],
]);

function locatorFor(elements: FakeElement[]): Record<string, unknown> {
  const first = elements[0];
  const handle = {
    innerText: vi.fn(async () => {
      if (!first) throw new Error("no element");
      return first.text;
    }),
    allInnerTexts: vi.fn(async () => elements.map((e) => e.text)),
    count: vi.fn(async () => elements.length),
    isVisible: vi.fn(async () => first !== undefined),
    getAttribute: vi.fn(async (name: string) => first?.attrs[name] ?? null),
    // check_element passes DOM callbacks that need a real browser, so answer
    // from the fixture by their shape: the tag callback first, attributes second.
    evaluate: vi.fn(async (fn: (el: never) => unknown) =>
      fn.toString().includes("tagName") ? first?.tag : first?.attrs),
    screenshot: vi.fn(async () => Buffer.alloc(0)),
    boundingBox: vi.fn(async () => ({ x: 0, y: 0, width: 100, height: 20 })),
  };
  return { ...handle, first: () => handle };
}

/** A Playwright `Page` double that serves the fixture without a browser binary. */
export function createFakePage(): Record<string, unknown> {
  let url = "about:blank";
  return {
    setDefaultTimeout: vi.fn(),
    close: vi.fn(async () => undefined),
    isClosed: vi.fn(() => false),
    goto: vi.fn(async (target: string) => {
      url = target;
    }),
    title: vi.fn(async () => "Test Page"),
    url: vi.fn(() => url),
    locator: vi.fn((selector: string) => {
      if (selector === "body") {
        const body = [...FIXTURE_ELEMENTS.get("h1, p.info") ?? []].map((e) => e.text).join("\n");
        return locatorFor([{ tag: "body", text: body, attrs: {} }]);
      }
      return locatorFor(FIXTURE_ELEMENTS.get(selector) ?? []);
    }),
    // evaluate runs page script: answer the three scripts the tests send.
    evaluate: vi.fn(async (script: string) => {
      if (script === "document.title") return "Test Page";
      if (script.startsWith("({")) return { x: 1, y: 2 };
      return undefined;
    }),
    screenshot: vi.fn(async () => Buffer.alloc(0)),
    viewportSize: vi.fn(() => ({ width: 1280, height: 720 })),
  };
}
