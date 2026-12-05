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
  "file:///etc/passwd",
  "javascript:alert(1)",
  "data:text/html,x",
  "ftp://example.com/",
];

describe("playwright UrlSanitizer", () => {
  it.each(BLOCKED)("refuses %s", (url) => {
    expect(() => UrlSanitizer.validate(url)).toThrow();
  });

  it.each(["https://example.com/", "HTTPS://Example.com/x", "http://93.184.216.34/"])("accepts %s", (url) => {
    expect(() => UrlSanitizer.validate(url)).not.toThrow();
  });
});
