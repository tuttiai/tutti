import { describe, expect, it } from "vitest";

import {
  ToolResultMediaSchema,
  base64Bytes,
  describeToolResultMedia,
  formatBytes,
  summariseToolResultMedia,
  toToolEndResult,
} from "../../src/index.js";
import type { ToolResultMedia } from "../../src/index.js";

const PNG: ToolResultMedia = { type: "image", media_type: "image/png", data: "A".repeat(4096) };

describe("ToolResultMediaSchema", () => {
  it("accepts an image and a named PDF", () => {
    expect(ToolResultMediaSchema.safeParse(PNG).success).toBe(true);
    expect(
      ToolResultMediaSchema.safeParse({ type: "document", media_type: "application/pdf", data: "QUJD", name: "a.pdf" }).success,
    ).toBe(true);
  });

  it("rejects an unknown type, a data: prefix, whitespace and an empty body", () => {
    expect(ToolResultMediaSchema.safeParse({ ...PNG, media_type: "image/bmp" }).success).toBe(false);
    expect(ToolResultMediaSchema.safeParse({ ...PNG, data: "data:image/png;base64,AAAA" }).success).toBe(false);
    expect(ToolResultMediaSchema.safeParse({ ...PNG, data: "AA AA" }).success).toBe(false);
    expect(ToolResultMediaSchema.safeParse({ ...PNG, data: "" }).success).toBe(false);
  });

  it("rejects a PDF that claims another media type", () => {
    expect(ToolResultMediaSchema.safeParse({ type: "document", media_type: "image/png", data: "QUJD" }).success).toBe(false);
  });
});

describe("media summaries", () => {
  it("computes decoded size with padding", () => {
    expect(base64Bytes("QUJD")).toBe(3);
    expect(base64Bytes("QUI=")).toBe(2);
    expect(base64Bytes("QQ==")).toBe(1);
  });

  it("describes a block without its data", () => {
    expect(describeToolResultMedia(PNG)).toBe("[image image/png 3 KB]");
    const doc: ToolResultMedia = { type: "document", media_type: "application/pdf", data: "QUJD", name: "r.pdf" };
    expect(describeToolResultMedia(doc)).toBe("[document application/pdf r.pdf 1 KB]");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });

  it("summarises and strips data from a tool end result", () => {
    const end = toToolEndResult({ content: "shot", is_error: false, media: [PNG] });
    expect(end).toEqual({ content: "shot", is_error: false, media: [{ type: "image", media_type: "image/png", bytes: 3072 }] });
    expect(JSON.stringify(end)).not.toContain("AAAA");
    expect(summariseToolResultMedia([])).toEqual([]);
    expect(toToolEndResult({ content: "x", media: [] })).toEqual({ content: "x" });
  });
});
