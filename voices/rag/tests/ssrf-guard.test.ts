import { afterEach, describe, expect, it, vi } from "vitest";
import { loadFromUrl } from "../src/sources/url.js";
import { assertSafeUrl } from "../src/utils/url-guard.js";

const BLOCKED = [
  "http://127.0.0.2/",
  "http://127.1/",
  "http://2130706433/",
  "http://0x7f000001/",
  "http://0177.0.0.1/",
  "http://0.0.0.0/",
  "http://0.1.2.3/",
  "http://100.64.0.1/",
  "http://[::]/",
  "http://[fc00::1]/",
  "http://[fe80::1]/",
  "http://[::ffff:127.0.0.1]/",
  "http://[::ffff:a00:1]/",
  "http://foo.localhost/",
  "http://localhost./",
];

describe("rag url-guard", () => {
  it.each(BLOCKED)("refuses %s", (url) => {
    expect(() => assertSafeUrl(url)).toThrow();
  });

  it("accepts a public address", () => {
    expect(() => assertSafeUrl("http://93.184.216.34/")).not.toThrow();
  });
});

describe("loadFromUrl redirects", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("refuses a redirect to the cloud metadata address", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 302,
      headers: new Headers({ location: "http://169.254.169.254/latest/meta-data/" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadFromUrl("https://public.example/doc.txt")).rejects.toThrow(/private IP range/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
