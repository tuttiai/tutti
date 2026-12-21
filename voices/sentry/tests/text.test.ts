import { describe, expect, it } from "vitest";

import { cap, clean, cleanUrl, count, when } from "../src/utils/text.js";

describe("clean", () => {
  it("replaces control characters and newlines with spaces and collapses runs", () => {
    expect(clean("a\u0000b\r\nc\td\u001b[31m", 100)).toBe("a b c d [31m");
  });

  it("removes bidirectional overrides and zero-width characters", () => {
    expect(clean("ab\u202Ecd\u200Bef\uFEFFgh", 100)).toBe("ab cd ef gh");
  });

  it("escapes the column separator so a value cannot add a column", () => {
    expect(clean("a | b", 100)).toBe("a \\| b");
  });

  it("escapes backslashes first so an escaped separator cannot reopen a column", () => {
    expect(clean("a \\| b", 100)).toBe("a \\\\\\| b");
    expect(clean("end\\", 100)).toBe("end\\\\");
  });

  it("cuts at the limit with an ellipsis", () => {
    const out = clean("x".repeat(500), 120);
    expect(out).toHaveLength(120);
    expect(out.endsWith("…")).toBe(true);
  });

  it("shows anything but a string as empty", () => {
    expect(clean(undefined, 10)).toBe("");
    expect(clean(42, 10)).toBe("");
  });
});

describe("cleanUrl", () => {
  it("drops the query string and the fragment", () => {
    expect(cleanUrl("https://a.example.com/p?token=abc#frag", 100)).toBe("https://a.example.com/p");
  });
});

describe("when and count", () => {
  it("formats a timestamp compactly and shows junk as ?", () => {
    expect(when("2026-12-21T17:55:09.123000Z")).toBe("2026-12-21 17:55Z");
    expect(when("not a date")).toBe("?");
    expect(when(undefined)).toBe("?");
  });

  it("reads Sentry's string counts", () => {
    expect(count("1843")).toBe("1843");
    expect(count(7)).toBe("7");
    expect(count(null)).toBe("?");
    expect(count("lots")).toBe("?");
  });
});

describe("cap", () => {
  it("leaves a short text alone", () => {
    expect(cap("short", 100)).toBe("short");
  });

  it("never exceeds the cap, and says how much was cut", () => {
    const text = Array.from({ length: 200 }, (_, i) => `line ${String(i)}`).join("\n");
    const out = cap(text, 500);
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out).toMatch(/… truncated \(\d+ more\)$/);
    const left = Number(/truncated \((\d+) more\)/.exec(out)?.[1]);
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(text.length);
  });

  it("keeps the footer whole after a cut", () => {
    const out = cap("y".repeat(2000), 500, "permalink: https://sous-lw.sentry.io/issues/1/");
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out.endsWith("permalink: https://sous-lw.sentry.io/issues/1/")).toBe(true);
    expect(out).toContain("… truncated (");
  });

  it("appends the footer without a marker when everything fits", () => {
    expect(cap("body", 100, "foot")).toBe("body\nfoot");
  });
});
