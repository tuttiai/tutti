/**
 * How each provider's request builder maps a tool result that carries media:
 * native blocks for Anthropic, a follow-up user message for the OpenAI-style
 * APIs, inline parts for Gemini. A result without media maps as it always did.
 */

import { describe, it, expect } from "vitest";
import type { ChatMessage } from "@tuttiai/types";

import { buildAnthropicPrompt } from "../src/providers/anthropic-request.js";
import { toGeminiContents } from "../src/providers/gemini-messages.js";
import { MEDIA_LIMITS, fitMedia, withNotes } from "../src/providers/media-limits.js";
import { toolResultMessages } from "../src/providers/openai-media.js";
import { PDF, PNG, imageOfChars, resultWith } from "./helpers/media-fixtures.js";

const MB = 1024 * 1024;

function conversation(...results: ReturnType<typeof resultWith>[]): ChatMessage[] {
  return [
    { role: "user", content: "look" },
    { role: "assistant", content: results.map((r) => ({ type: "tool_use" as const, id: r.tool_use_id, name: "shot", input: {} })) },
    { role: "user", content: results },
    { role: "user", content: "and now?" },
  ];
}

describe("fitMedia", () => {
  it("keeps blocks within the limit and notes the ones over it", () => {
    const fitted = fitMedia([PNG, imageOfChars(MEDIA_LIMITS.anthropic.image_chars + 4)], MEDIA_LIMITS.anthropic);
    expect(fitted.accepted).toEqual([PNG]);
    expect(fitted.notes).toHaveLength(1);
    expect(fitted.notes[0]).toContain("over the 5 MB");
    expect(fitted.notes[0]).not.toContain("AAAA");
  });

  it("applies the PDF limit to documents, and nothing to no media", () => {
    expect(fitMedia([PDF], { image_chars: 1, document_chars: 10 * MB }).accepted).toEqual([PDF]);
    expect(fitMedia(undefined, MEDIA_LIMITS.openai)).toEqual({ accepted: [], notes: [] });
    expect(withNotes("a", [])).toBe("a");
    expect(withNotes("a", ["n"])).toBe("a\nn");
  });
});

describe("Anthropic", () => {
  it("puts text then native image and document blocks inside the tool_result", () => {
    const prompt = buildAnthropicPrompt({ model: "m", messages: conversation(resultWith([PNG, PDF])).slice(0, 3) });
    const block = (prompt.messages.at(-1)?.content as unknown[])[0];
    expect(block).toMatchObject({
      type: "tool_result",
      tool_use_id: "t1",
      content: [
        { type: "text", text: "Screenshot taken." },
        { type: "image", source: { type: "base64", media_type: "image/png", data: PNG.data } },
        { type: "document", title: "report.pdf", source: { type: "base64", media_type: "application/pdf" } },
      ],
    });
    expect(block).not.toHaveProperty("media");
  });

  it("maps earlier messages the same way and leaves text-only results untouched", () => {
    const prompt = buildAnthropicPrompt({ model: "m", messages: conversation(resultWith([PNG]), { type: "tool_result", tool_use_id: "t2", content: "plain" }) });
    const earlier = prompt.messages.at(2)?.content as unknown[];
    expect((earlier[0] as { content: unknown[] }).content).toHaveLength(2);
    expect(earlier[1]).toEqual({ type: "tool_result", tool_use_id: "t2", content: "plain" });
  });

  it("replaces an over-limit image with a note instead of sending it", () => {
    const big = imageOfChars(MEDIA_LIMITS.anthropic.image_chars + 1);
    const prompt = buildAnthropicPrompt({ model: "m", messages: conversation(resultWith([big, PNG])) });
    const content = ((prompt.messages.at(2)?.content as unknown[])[0] as { content: { type: string; text?: string }[] }).content;
    expect(content.map((c) => c.type)).toEqual(["text", "image"]);
    expect(content[0]?.text).toContain("was not shown");
  });
});

describe("OpenAI-style tool messages", () => {
  it("keeps tool messages together and adds one labelled user message after them", () => {
    const out = toolResultMessages([resultWith([PNG], "c1"), resultWith([PDF], "c2")], MEDIA_LIMITS.openai);
    expect(out.map((m) => m.role)).toEqual(["tool", "tool", "user"]);
    expect(out[0]).toMatchObject({ tool_call_id: "c1", content: expect.stringContaining("attached file") });
    const parts = (out[2] as { content: { type: string; text?: string }[] }).content;
    expect(parts.map((p) => p.type)).toEqual(["text", "image_url", "text", "file"]);
    expect(parts[0]?.text).toContain("c1");
    expect(parts[2]?.text).toContain("c2");
    expect(parts[3]).toMatchObject({ file: { filename: "report.pdf", file_data: expect.stringMatching(/^data:application\/pdf;base64,/) } });
  });

  it("maps a result with no media to the one tool message it always was", () => {
    const out = toolResultMessages([{ type: "tool_result", tool_use_id: "c1", content: "ok" }, { type: "text", text: "ignored" }], MEDIA_LIMITS.openai);
    expect(out).toEqual([{ role: "tool", tool_call_id: "c1", content: "ok" }]);
  });

  it("sends no user message when every file is over the limit, only the note", () => {
    const big = imageOfChars(MEDIA_LIMITS.openai.image_chars + 1);
    const out = toolResultMessages([resultWith([big])], MEDIA_LIMITS.openai);
    expect(out).toHaveLength(1);
    expect((out[0] as { content: string }).content).toContain("was not shown");
  });
});

describe("Gemini", () => {
  it("adds inlineData after every functionResponse, led by a text part", () => {
    const contents = toGeminiContents(conversation(resultWith([PNG, PDF], "t1"), resultWith([], "t2")));
    const parts = contents.at(2)?.parts ?? [];
    expect(parts.map((p) => Object.keys(p)[0])).toEqual(["functionResponse", "functionResponse", "text", "inlineData", "inlineData"]);
    expect(parts[3]).toEqual({ inlineData: { mimeType: "image/png", data: PNG.data } });
    expect(parts[4]).toEqual({ inlineData: { mimeType: "application/pdf", data: PDF.data } });
  });

  it("notes a file over the limit in the response text", () => {
    const big = imageOfChars(MEDIA_LIMITS.gemini.image_chars + 1);
    const part = toGeminiContents(conversation(resultWith([big]))).at(2)?.parts.at(0);
    expect(JSON.stringify(part)).toContain("was not shown");
    expect(toGeminiContents(conversation(resultWith([big]))).at(2)?.parts).toHaveLength(1);
  });
});
