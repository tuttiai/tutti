import { afterEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";
import { createFetchUrlTool } from "../src/tools/fetch-url.js";
import { createFetchSitemapTool } from "../src/tools/fetch-sitemap.js";
import { clearCache } from "../src/cache.js";
import { assertSafeUrl } from "../src/utils/url-guard.js";
import { safeFetch } from "../src/utils/safe-fetch.js";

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
  "http://[::a9fe:a9fe]/",
  "http://[::2]/",
  "http://[64:ff9b::a9fe:a9fe]/",
  "http://[64:ff9b::a00:1]/",
  "http://[64:ff9b:1::7f00:1]/",
  "http://[2002:a9fe:a9fe::1]/",
  "http://[2002:c0a8:101::1]/",
  "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/",
  "http://[fec0::1]/",
  "http://[::7f00:1]/",
  "http://[::127.0.0.1]/",
  "http://[64:ff9b::7f00:1]/",
  "http://[64:ff9b::127.0.0.1]/",
  "http://[2002:7f00:1::]/",
  "http://metadata.google.internal/computeMetadata/v1/",
];

describe("web url-guard", () => {
  it.each(BLOCKED)("refuses %s", (url) => {
    expect(() => assertSafeUrl(url)).toThrow();
  });

  it.each(["http://93.184.216.34/", "https://example.com/", "http://172.32.0.1/", "http://100.128.0.1/", "http://[64:ff9b::808:808]/", "http://[2002:808:808::]/", "http://[2606:4700::1111]/"])(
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

describe("web url-guard DNS gap", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Known gap, tracked in the PR that added this test: the guard only inspects
  // literal IPs, so a public-looking name that resolves to 127.0.0.1 (for
  // example `localtest.me`) is fetched. `it.fails` turns green when a
  // resolve-then-check fix lands, at which point it should become a plain `it`.
  it.fails("refuses a hostname that resolves to loopback", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers(), text: async () => "SECRET" });
    vi.stubGlobal("fetch", fetchMock);
    await expect(safeFetch("http://localtest.me/")).rejects.toThrow();
  });
});

describe("reserved, multicast and metadata hosts", () => {
  it.each([
    "http://192.0.0.1/",
    "http://198.18.0.1/",
    "http://198.19.255.255/",
    "http://224.0.0.1/",
    "http://240.0.0.1/",
    "http://255.255.255.255/",
    "http://[ff02::1]/",
    "http://[100::1]/",
    "http://[::ffff:e000:1]/",
  ])("refuses %s", (url) => {
    expect(() => assertSafeUrl(url)).toThrow();
  });

  it.each(["http://198.17.0.1/", "http://198.20.0.1/", "http://223.255.255.255/", "http://192.0.1.1/"])("still accepts the public neighbour %s", (url) => {
    expect(() => assertSafeUrl(url)).not.toThrow();
  });
});
