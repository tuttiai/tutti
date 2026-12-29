/**
 * Claude Code with media: stream-json input only when a call carries media,
 * text input byte-for-byte unchanged otherwise, for both the whole prompt and
 * the delta sent to a resumed session.
 */

import { describe, it, expect, vi } from "vitest";
import type { ChatMessage, ChatRequest } from "@tuttiai/types";

import { ClaudeCodeProvider } from "../src/providers/claude-code.js";
import type { ClaudeCodeInvocation, ClaudeCodeRunResult } from "../src/providers/claude-code-process.js";
import { attachMedia, buildStreamInput, resultLine } from "../src/providers/claude-code-media.js";
import { buildDeltaPrompt, buildPrompt } from "../src/providers/claude-code-protocol.js";
import { MEDIA_LIMITS } from "../src/providers/media-limits.js";
import { PDF, PNG, imageOfChars, resultWith } from "./helpers/media-fixtures.js";

const tool = { name: "shot", description: "Screenshot", input_schema: { type: "object" } };
const call: ChatMessage = { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "shot", input: { page: 1 } }] };
const withMedia: ChatMessage[] = [{ role: "user", content: "look" }, call, { role: "user", content: [resultWith([PNG, PDF])] }];
const textOnly: ChatMessage[] = [
  { role: "user", content: "look" },
  call,
  { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "plain" }] },
];
const reply = { type: "result", is_error: false, session_id: "s1", structured_output: { text: "red", tool_calls: [] } };

function ok(stdout: string): ClaudeCodeRunResult {
  return { exit_code: 0, stdout, stderr: "", timed_out: false };
}

function run(messages: ChatMessage[], stdout: string): { runner: ReturnType<typeof vi.fn>; p: ClaudeCodeProvider; req: ChatRequest } {
  const runner = vi.fn<(i: ClaudeCodeInvocation) => Promise<ClaudeCodeRunResult>>().mockResolvedValue(ok(stdout));
  return { runner, p: new ClaudeCodeProvider({ runner, cwd: "/w" }), req: { model: "m", messages, tools: [tool] } };
}

function sent(runner: ReturnType<typeof vi.fn>): ClaudeCodeInvocation {
  return runner.mock.calls.at(-1)?.[0] as ClaudeCodeInvocation; // vi.fn keeps the invocation type only loosely
}

describe("prompt text", () => {
  it("never contains base64 and labels each attachment", () => {
    const text = buildPrompt({ model: "m", messages: withMedia });
    expect(text).not.toContain(PNG.data);
    expect(text).toContain("Attachment 1: [image image/png");
    expect(text).toContain("Attachment 2: [document application/pdf report.pdf");
  });

  it("is unchanged for messages without media", () => {
    const text = buildPrompt({ model: "m", messages: textOnly });
    expect(text).toContain(JSON.stringify(textOnly.at(2)));
    expect(attachMedia(textOnly).attachments).toEqual([]);
  });

  it("labels media in a resumed delta, beside the call it answers", () => {
    const delta = withMedia.slice(2);
    const text = buildDeltaPrompt(withMedia, delta);
    expect(text).toContain('"tool":"shot"');
    expect(text).toContain("Attachment 1:");
    expect(text).not.toContain(PNG.data);
  });

  it("notes media over the limit instead of attaching it", () => {
    const big = attachMedia([{ role: "user", content: [resultWith([imageOfChars(MEDIA_LIMITS.claude_code.image_chars + 1)])] }]);
    expect(big.attachments).toEqual([]);
    expect(JSON.stringify(big.shown)).toContain("was not shown");
  });
});

describe("stream-json input", () => {
  it("is one user message with the text then each labelled native block", () => {
    const line = buildStreamInput("prompt", attachMedia(withMedia).attachments);
    expect(line.endsWith("\n")).toBe(true);
    const parsed = JSON.parse(line) as { type: string; message: { content: Record<string, unknown>[] } };
    expect(parsed.type).toBe("user");
    expect(parsed.message.content.map((c) => c["type"])).toEqual(["text", "text", "image", "text", "document"]);
    expect(parsed.message.content[2]).toEqual({ type: "image", source: { type: "base64", media_type: "image/png", data: PNG.data } });
    expect(parsed.message.content[4]).toMatchObject({ type: "document", title: "report.pdf" });
  });

  it("takes the final result object out of the event stream", () => {
    const stream = [JSON.stringify({ type: "system" }), JSON.stringify({ type: "assistant" }), JSON.stringify(reply), ""].join("\n");
    expect(JSON.parse(resultLine(stream))).toMatchObject({ type: "result" });
    expect(resultLine("not json")).toBe("not json");
    expect(resultLine('{"type":"result" broken')).toBe('{"type":"result" broken');
  });
});

describe("ClaudeCodeProvider with media", () => {
  it("switches to stream-json input and output and parses the result line", async () => {
    const { runner, p, req } = run(withMedia, [JSON.stringify({ type: "system" }), JSON.stringify(reply)].join("\n"));
    const res = await p.chat(req);
    expect(res.content).toEqual([{ type: "text", text: "red" }]);
    const inv = sent(runner);
    expect(inv.args).toEqual(expect.arrayContaining(["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]));
    expect(inv.args).not.toContain("json");
    expect(JSON.parse(inv.stdin.trim())).toMatchObject({ type: "user" });
  });

  it("keeps text input and json output when there is no media", async () => {
    const { runner, p, req } = run(textOnly, JSON.stringify(reply));
    await p.chat(req);
    const inv = sent(runner);
    expect(inv.args.slice(0, 3)).toEqual(["-p", "--output-format", "json"]);
    expect(inv.args).not.toContain("--input-format");
    expect(inv.stdin).toBe(buildPrompt(req));
  });

  it("sends only the new media when it resumes a session", async () => {
    const { runner, p, req } = run(textOnly, JSON.stringify(reply));
    await p.chat(req);
    const next: ChatMessage[] = [
      ...textOnly,
      { role: "assistant", content: [{ type: "text", text: "red" }] },
      { role: "user", content: [resultWith([PNG], "t9")] },
    ];
    runner.mockResolvedValue(ok(JSON.stringify(reply)));
    await p.chat({ ...req, messages: next });
    const inv = sent(runner);
    expect(inv.args).toContain("--resume");
    expect(inv.args).toContain("stream-json");
    expect(inv.stdin.match(/"type":"image"/g)).toHaveLength(1);
  });
});
