import { describe, expect, it } from "vitest";
import { safeUrl } from "../src/utils/url-guard.js";

describe("notion safeUrl host checks", () => {
  it.each([
    "https://[::a00:1]/a.png",
    "https://[64:ff9b::a00:1]/a.png",
    "https://[2002:a00:1::]/a.png",
    "https://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/a.png",
    "https://[fec0::1]/a.png",
    "https://metadata.google.internal/a.png",
    "https://metadata.goog/a.png",
    "https://192.0.0.1/a.png",
    "https://198.18.0.1/a.png",
    "https://224.0.0.1/a.png",
    "https://255.255.255.255/a.png",
    "https://[ff02::1]/a.png",
    "https://[100::1]/a.png",
  ])("refuses %s", (url) => {
    expect(safeUrl(url, false)).toBeUndefined();
  });

  it.each(["https://example.com/a.png", "https://93.184.216.34/a.png", "https://[2606:4700::1111]/a.png", "https://[64:ff9b::808:808]/a.png", "https://[2002:808:808::]/a.png"])("accepts %s", (url) => {
    expect(safeUrl(url, false)).toBe(url);
  });
});
