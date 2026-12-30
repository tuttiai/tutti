import { describe, expect, it } from "vitest";

import { balanceProblem, checkWindow, composeFilter } from "../src/utils/filter.js";

describe("balanceProblem", () => {
  it.each([
    ["severity>=ERROR"],
    ["(a OR b) AND c"],
    ['textPayload:"a ) b"'],
    ['textPayload:"say \\"(\\" now"'],
    ["((a) OR (b))"],
  ])("accepts %s", (filter) => {
    expect(balanceProblem(filter)).toBeUndefined();
  });

  it.each([
    ["a) OR (b"],
    ["a)"],
    ["(a"],
    ["((a)"],
    ['a AND "unclosed'],
    ['"ends in escape\\"'],
    ["a\\) OR (b"],
    ["severity>=ERROR --"],
    ["-- (\n a) OR b --"],
    ["a --b"],
  ])("refuses %s", (filter) => {
    expect(balanceProblem(filter)).toBeDefined();
  });
});

describe("comments", () => {
  it("allows -- and a lone hyphen inside a quoted string or as a minus", () => {
    expect(balanceProblem('textPayload:"a -- b"')).toBeUndefined();
    expect(balanceProblem("jsonPayload.n>-1")).toBeUndefined();
  });

  it("says comments are not allowed", () => {
    expect(balanceProblem("a -- (")).toContain("comment");
  });
});

describe("composeFilter and checkWindow", () => {
  it("wraps the filter in its window", () => {
    const window = checkWindow({ from: "2026-12-30T08:00:00+01:00", to: "2026-12-30T09:00:00Z" }, 24);
    if (!window.ok) throw new Error(window.message);
    expect(composeFilter("a", window.data)).toBe('timestamp >= "2026-12-30T07:00:00.000Z" AND timestamp < "2026-12-30T09:00:00.000Z" AND (\na\n)');
  });

  it("refuses from at or after to, and a window longer than the limit", () => {
    expect(checkWindow({ from: "2026-12-30T09:00:00Z", to: "2026-12-30T09:00:00Z" }, 24).ok).toBe(false);
    expect(checkWindow({ from: "2026-12-30T10:00:00Z", to: "2026-12-30T09:00:00Z" }, 24).ok).toBe(false);
    expect(checkWindow({ from: "2026-12-29T08:00:00Z", to: "2026-12-30T08:00:01Z" }, 24).ok).toBe(false);
    expect(checkWindow({ from: "2026-12-29T08:00:00Z", to: "2026-12-30T08:00:00Z" }, 24).ok).toBe(true);
  });

  it("refuses text that is not a date", () => {
    expect(checkWindow({ from: "yesterday", to: "now" }, 24).ok).toBe(false);
  });
});
