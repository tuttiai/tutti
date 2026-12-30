import { describe, expect, it } from "vitest";

import { cap, clean, flat } from "../src/utils/text.js";

const LONE_HIGH = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/;

describe("clean and flat", () => {
  it.each([
    ["a tag character", "a\u{E0041}b"],
    ["a soft hyphen", "a\u00ADb"],
    ["an Arabic letter mark", "a\u061Cb"],
    ["a Mongolian vowel separator", "a\u180Eb"],
    ["an interlinear annotation", "a\uFFF9b"],
    ["a variation selector", "a\uFE0Fb"],
    ["a supplementary variation selector", "a\u{E0100}b"],
    ["a bidirectional override", "a\u202Eb"],
  ])("replaces %s with a space", (_label, text) => {
    expect(clean(text, 20)).toBe("a b");
    expect(flat(text, 20)).toBe("a b");
  });

  it("never ends in half an emoji", () => {
    for (const limit of [2, 3, 4, 5]) {
      expect(clean("😀".repeat(10), limit)).not.toMatch(LONE_HIGH);
      expect(flat("😀".repeat(10), limit)).not.toMatch(LONE_HIGH);
    }
  });
});

describe("cap", () => {
  it("never ends in half an emoji, whatever the limit", () => {
    for (let max = 60; max < 70; max += 1) {
      const out = cap("😀".repeat(100), max, "end");
      expect(out.length).toBeLessThanOrEqual(max);
      expect(out).not.toMatch(LONE_HIGH);
    }
    expect(cap("😀".repeat(100), 61)).not.toMatch(LONE_HIGH);
  });
});
