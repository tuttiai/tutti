import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mocks = vi.hoisted(() => ({ execFile: vi.fn() }));
vi.mock("node:child_process", () => ({ execFile: mocks.execFile }));

import { isSafeBrowserUrl, openBrowser } from "../src/open-browser.js";

const realPlatform = Object.getOwnPropertyDescriptor(process, "platform");

function setPlatform(value: string): void {
  Object.defineProperty(process, "platform", { value, configurable: true });
}

describe("isSafeBrowserUrl", () => {
  it.each([
    "http://localhost:4747/studio",
    "http://127.0.0.1:3000/studio",
    "http://[::1]:3000/studio",
    "http://my-host.local:3000/studio",
  ])("accepts %s", (url) => {
    expect(isSafeBrowserUrl(url)).toBe(true);
  });

  it.each([
    "https://localhost:3000/studio",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://localhost:3000/studio?a=1&calc",
    "http://localhost:3000/studio#x",
    "http://user:pw@localhost:3000/studio",
    "http://localhost&calc:3000/studio",
    "http://localhost:3000/studio&calc",
    "http://localhost:3000/a b",
    "http://localhost:3000/%26calc",
    "not a url",
  ])("rejects %s", (url) => {
    expect(isSafeBrowserUrl(url)).toBe(false);
  });
});

describe("openBrowser", () => {
  beforeEach(() => {
    mocks.execFile.mockReset();
  });

  afterEach(() => {
    if (realPlatform) Object.defineProperty(process, "platform", realPlatform);
  });

  it("passes a safe URL as one argv element on macOS", () => {
    setPlatform("darwin");
    expect(openBrowser("http://localhost:4747/studio")).toBe(true);
    expect(mocks.execFile.mock.calls[0]?.[0]).toBe("open");
    expect(mocks.execFile.mock.calls[0]?.[1]).toEqual(["http://localhost:4747/studio"]);
  });

  it("never starts cmd.exe for a URL carrying shell syntax", () => {
    setPlatform("win32");
    expect(openBrowser("http://localhost:3000/studio&calc")).toBe(false);
    expect(openBrowser("http://x&calc:3000/studio")).toBe(false);
    expect(mocks.execFile).not.toHaveBeenCalled();
  });
});
