import { describe, expect, it } from "vitest";
import { UrlSanitizer } from "../src/utils/sanitize.js";

const BLOCKED = [
  "http://169.254.169.254/latest/meta-data/",
  "http://10.0.0.1/",
  "http://172.16.0.1/",
  "http://192.168.0.1/",
  "http://100.64.0.1/",
  "http://0.0.0.0/",
  "http://2852039166/",
  "http://0xa9fea9fe/",
  "http://0251.0376.0251.0376/",
  "http://[fd00::1]/",
  "http://[fe80::1]/",
  "http://[::ffff:169.254.169.254]/",
  "HTTP://10.0.0.1/",
  "http://[::a9fe:a9fe]/",
  "http://[::2]/",
  "http://[64:ff9b::a9fe:a9fe]/",
  "http://[64:ff9b::a00:1]/",
  "http://[64:ff9b:1::7f00:1]/",
  "http://[2002:a9fe:a9fe::1]/",
  "http://[2002:c0a8:101::1]/",
  "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/",
  "http://[fec0::1]/",
  "file:///etc/passwd",
  "javascript:alert(1)",
  "data:text/html,x",
  "ftp://example.com/",
];

describe("playwright UrlSanitizer", () => {
  it.each(BLOCKED)("refuses %s", (url) => {
    expect(() => UrlSanitizer.validate(url)).toThrow();
  });

  it.each(["https://example.com/", "HTTPS://Example.com/x", "http://93.184.216.34/", "http://[64:ff9b::808:808]/", "http://[2002:808:808::]/", "http://[2606:4700::1111]/", "http://[::1]/", "http://[::7f00:1]/", "http://[64:ff9b::7f00:1]/", "http://127.0.0.1/"])("accepts %s", (url) => {
    expect(() => UrlSanitizer.validate(url)).not.toThrow();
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
    "http://metadata.google.internal/",
    "http://metadata.goog./",
  ])("refuses %s", (url) => {
    expect(() => UrlSanitizer.validate(url)).toThrow();
  });

  it.each(["http://198.17.0.1/", "http://198.20.0.1/", "http://223.255.255.255/", "http://192.0.1.1/"])("still accepts the public neighbour %s", (url) => {
    expect(() => UrlSanitizer.validate(url)).not.toThrow();
  });
});
