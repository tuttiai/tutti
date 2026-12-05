import { afterEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";
import { createFetchUrlTool } from "../src/tools/fetch-url.js";
import { createFetchSitemapTool } from "../src/tools/fetch-sitemap.js";
import { clearCache } from "../src/cache.js";
import { assertSafeUrl } from "../src/utils/url-guard.js";

const ctx: ToolContext = { session_id: "s", agent_name: "a" };

const BLOCKED = [
  "http://127.0.0.1/",
  "http://127.0.0.2/",
  "http://127.1/",
  "http://2130706433/",
  "http://0x7f000001/",
  "http://0177.0.0.1/",
  "http://0.0.0.0/",
  "http://0.1.2.3/",
  "http://10.0.0.1/",
  "http://172.16.0.1/",
  "http://172.31.255.255/",
  "http://192.168.1.1/",
  "http://169.254.169.254/latest/meta-data/",
  "http://100.64.0.1/",
  "http://[::1]/",
  "http://[::]/",
  "http://[fc00::1]/",
  "http://[fd12:3456::1]/",
  "http://[fe80::1]/",
  "http://[::ffff:127.0.0.1]/",
  "http://[::ffff:a00:1]/",
  "http://localhost/",
  "http://foo.localhost/",
  "http://localhost./",
];

describe("web url-guard", () => {
  it.each(BLOCKED)("refuses %s", (url) => {
    expect(() => assertSafeUrl(url)).toThrow();
  });

  it.each(["http://93.184.216.34/", "https://example.com/", "http://172.32.0.1/", "http://100.128.0.1/"])(
    "accepts %s",
    (url) => {
      expect(() => assertSafeUrl(url)).not.toThrow();
    },
  );
});

describe("web tools re-validate redirects", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCache();
  });

  function stubRedirect(to: string): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn().mockImplementation(async (target: URL | string) => {
      if (String(target).startsWith("https://public.example/")) {
        return { ok: false, status: 302, headers: new Headers({ location: to }) };
      }
      return { ok: true, status: 200, headers: new Headers({ "content-type": "text/plain" }), text: async () => "SECRET" };
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("fetch_url refuses a redirect to the cloud metadata address", async () => {
    const fetchMock = stubRedirect("http://169.254.169.254/latest/meta-data/");
    const tool = createFetchUrlTool();
    const result = await tool.execute(tool.parameters.parse({ url: "https://public.example/a" }), ctx);
    expect(result.is_error).toBe(true);
    expect(result.content).not.toContain("SECRET");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Redirects are followed by hand so each hop is validated, never by fetch itself.
    expect(fetchMock.mock.calls.every((call) => (call[1] as RequestInit).redirect === "manual")).toBe(true);
  });

  it("fetch_sitemap refuses a redirect to a loopback address", async () => {
    const fetchMock = stubRedirect("http://127.0.0.1:8080/sitemap.xml");
    const tool = createFetchSitemapTool();
    const result = await tool.execute(tool.parameters.parse({ url: "https://public.example/sitemap.xml" }), ctx);
    expect(result.is_error).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fetch_url follows a redirect to another public host", async () => {
    const fetchMock = stubRedirect("https://other.example/b");
    const tool = createFetchUrlTool();
    const result = await tool.execute(tool.parameters.parse({ url: "https://public.example/a" }), ctx);
    expect(result.is_error).not.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
