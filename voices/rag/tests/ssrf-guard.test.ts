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

describe("rag url-guard", () => {
  it.each(BLOCKED)("refuses %s", (url) => {
    expect(() => assertSafeUrl(url)).toThrow();
  });

  it.each(["http://93.184.216.34/", "http://[64:ff9b::808:808]/", "http://[2002:808:808::]/", "http://[2606:4700::1111]/"])(
    "accepts %s",
    (url) => {
      expect(() => assertSafeUrl(url)).not.toThrow();
    },
  );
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
