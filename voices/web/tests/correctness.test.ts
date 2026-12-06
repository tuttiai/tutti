import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import type { ToolContext } from "@tuttiai/types";
import { createFetchUrlTool } from "../src/tools/fetch-url.js";
import { createFetchSitemapTool } from "../src/tools/fetch-sitemap.js";
import { clearCache } from "../src/cache.js";

const ctx: ToolContext = { session_id: "s", agent_name: "a" };
const fetchUrl = createFetchUrlTool();
const fetchSitemap = createFetchSitemapTool();

function respond(body: BodyInit, contentType?: string): void {
  const headers = contentType === undefined ? {} : { "content-type": contentType };
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(body, { headers })));
}

async function fetchPage(url = "https://example.com/p"): Promise<{ title: string; content: string; is_error?: boolean }> {
  const result = await fetchUrl.execute(fetchUrl.parameters.parse({ url }), ctx);
  if (result.is_error) return { title: "", content: result.content, is_error: true };
  return JSON.parse(result.content) as { title: string; content: string };
}

beforeEach(() => {
  clearCache();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("fetch_url charset", () => {
  it("decodes the body with the charset the server declares", async () => {
    respond(Buffer.from("caf\xe9 cr\xe8me", "latin1"), "text/plain; charset=iso-8859-1");
    expect((await fetchPage()).content).toBe("café crème");
  });

  it("decodes an HTML page by its meta charset when the header names none", async () => {
    const html = Buffer.from(
      '<html><head><meta charset="windows-1252"><title>T</title></head><body><article><p>Caf\xe9 au lait is a drink.</p></article></body></html>',
      "latin1",
    );
    respond(html, "text/html");
    expect((await fetchPage()).content).toContain("Café au lait");
  });

  it("falls back to utf-8 for a charset it does not know", async () => {
    respond("héllo", "text/plain; charset=made-up-9");
    expect((await fetchPage()).content).toBe("héllo");
  });
});

describe("fetch_url response size", () => {
  it("stops reading a huge body instead of buffering all of it", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(1_000_000).fill(97);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        if (pulled > 200) controller.close();
        else controller.enqueue(chunk);
      },
    });
    respond(stream, "text/plain");
    const page = await fetchPage();
    expect(page.content.length).toBeLessThan(40_000);
    expect(pulled).toBeLessThan(20);
  });
});

describe("fetch_url content types", () => {
  it("refuses a binary content type rather than returning decoded bytes", async () => {
    respond(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255]), "image/png");
    const page = await fetchPage();
    expect(page.is_error).toBe(true);
    expect(page.content).toContain("image/png");
  });
});

describe("fetch_url HTML to text", () => {
  it("keeps words from adjacent block elements apart", async () => {
    respond("<html><head><title>T</title></head><body><article><h1>Heading</h1><p>First paragraph is here.</p><p>Second paragraph is here.</p></article></body></html>", "text/html");
    const { content } = await fetchPage();
    expect(content).not.toContain("HeadingFirst");
    expect(content).not.toContain("here.Second");
  });

  it("keeps list items apart and leaves out scripts and styles", async () => {
    respond("<html><head><style>.x{color:red}</style></head><body><script>var secret=1;</script><ul><li>Alpha</li><li>Beta</li></ul></body></html>", "text/html");
    const { content } = await fetchPage();
    expect(content).toContain("Alpha");
    expect(content).toContain("Beta");
    expect(content).not.toContain("AlphaBeta");
    expect(content).not.toContain("secret");
    expect(content).not.toContain("color:red");
  });
});

describe("fetch_sitemap", () => {
  async function urlsFrom(xml: string): Promise<string> {
    respond(xml, "application/xml");
    const result = await fetchSitemap.execute(fetchSitemap.parameters.parse({ url: "https://example.com/sitemap.xml" }), ctx);
    return result.content;
  }

  it("decodes XML entities in locations", async () => {
    const out = await urlsFrom("<urlset><url><loc>https://example.com/a?x=1&amp;y=2</loc></url></urlset>");
    expect(out).toContain("https://example.com/a?x=1&y=2");
    expect(out).not.toContain("&amp;");
  });

  it("reads a location split over several lines and a CDATA location", async () => {
    const out = await urlsFrom(
      "<urlset><url><loc>\n  https://example.com/one\n</loc></url><url><loc><![CDATA[https://example.com/two?a=1&b=2]]></loc></url></urlset>",
    );
    expect(out).toContain("https://example.com/one");
    expect(out).toContain("https://example.com/two?a=1&b=2");
    expect(out).not.toContain("CDATA");
  });

  it("caps a very large listing and says how many were left out", async () => {
    const locs = Array.from({ length: 5000 }, (_, i) => `<url><loc>https://example.com/p${i}</loc></url>`).join("");
    const out = await urlsFrom(`<urlset>${locs}</urlset>`);
    expect(out.split("\n").length).toBeLessThan(1200);
    expect(out).toContain("truncated");
  });
});
