/**
 * Unit tests for the empty-reply guard shared by the Codex and Gemini CLI
 * providers: a reply with no text and no tool call is asked again once, and
 * a second one is an error. Runners are injected, so no CLI is started.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest, ChatResponse } from "@tuttiai/types";

import { ProviderError } from "../src/errors.js";
import { logger } from "../src/logger.js";
import { answerOrAskAgain, CLI_EMPTY_REPLY_RETRY, withNote } from "../src/providers/cli-empty-reply.js";
import type { CliInvocation, CliRunResult } from "../src/providers/cli-process.js";
import { CodexCliProvider } from "../src/providers/codex-cli.js";
import { GeminiCliProvider } from "../src/providers/gemini-cli.js";

const who = { provider: "test-cli", label: "Test CLI" };
const tool = { name: "get_weather", description: "Weather.", input_schema: { type: "object" } };
const request = (model: string): ChatRequest => ({
  model,
  system: "You are a weather agent.",
  messages: [{ role: "user", content: "Weather in Paris?" }],
  tools: [tool],
});
const reply = (content: ChatResponse["content"]): ChatResponse => ({
  id: "",
  content,
  stop_reason: "end_turn",
  usage: { input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 3 },
});
const ok = (stdout: string): CliRunResult => ({ exit_code: 0, stdout, stderr: "", timed_out: false });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("answerOrAskAgain", () => {
  it("returns a reply that carries something without asking again", async () => {
    const ask = vi.fn(() => Promise.resolve(reply([{ type: "text", text: "Sunny." }])));
    const response = await answerOrAskAgain(who, ask);
    expect(response.content).toEqual([{ type: "text", text: "Sunny." }]);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith();
  });

  it("asks again with the note, warns, and reports both calls' usage", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const ask = vi
      .fn<(note?: string) => Promise<ChatResponse>>()
      .mockResolvedValueOnce(reply([]))
      .mockResolvedValueOnce(reply([{ type: "text", text: "DELEGATE investigator: check it." }]));
    const response = await answerOrAskAgain(who, ask);
    expect(ask).toHaveBeenLastCalledWith(CLI_EMPTY_REPLY_RETRY);
    expect(response.content).toEqual([{ type: "text", text: "DELEGATE investigator: check it." }]);
    expect(response.usage).toEqual({ input_tokens: 20, output_tokens: 4, cache_read_input_tokens: 6 });
    expect(warn).toHaveBeenCalledWith({ provider: "test-cli" }, expect.stringMatching(/Test CLI replied with no text/));
  });

  it("fails rather than end the turn with nothing when the second reply is empty too", async () => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const ask = vi.fn(() => Promise.resolve(reply([])));
    const failure = answerOrAskAgain(who, ask);
    await expect(failure).rejects.toBeInstanceOf(ProviderError);
    await expect(failure).rejects.toThrow("Test CLI replied with no text and no tool call, twice.");
    expect(ask).toHaveBeenCalledTimes(2);
  });
});

describe("withNote", () => {
  it("puts the note after the prompt, or leaves the prompt alone", () => {
    expect(withNote("prompt", "note")).toBe("prompt\n\nnote");
    expect(withNote("prompt", undefined)).toBe("prompt");
  });
});

describe("CodexCliProvider empty reply", () => {
  const line = (event: unknown): string => `${JSON.stringify(event)}\n`;
  const codex = (text: string, calls: unknown[] = []): CliRunResult =>
    ok(
      line({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify({ text, tool_calls: calls }) } }) +
        line({ type: "turn.completed", usage: { input_tokens: 100, cached_input_tokens: 30, cache_write_input_tokens: 5, output_tokens: 20 } }),
    );

  beforeEach(() => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
  });

  it("asks again with the whole conversation and the note, and reports both calls' usage", async () => {
    const runner = vi
      .fn<(invocation: CliInvocation) => Promise<CliRunResult>>()
      .mockResolvedValueOnce(codex(""))
      .mockResolvedValueOnce(codex("DELEGATE investigator: check it."));
    const response = await new CodexCliProvider({ runner }).chat(request("gpt-5.4"));
    expect(response.content).toEqual([{ type: "text", text: "DELEGATE investigator: check it." }]);
    expect(runner).toHaveBeenCalledTimes(2);
    const stdin = runner.mock.calls.at(1)?.[0].stdin ?? "";
    expect(stdin).toContain("Weather in Paris?");
    expect(stdin.endsWith(`\n\n${CLI_EMPTY_REPLY_RETRY}`)).toBe(true);
    expect(runner.mock.calls.at(0)?.[0].stdin).not.toContain(CLI_EMPTY_REPLY_RETRY);
    expect(response.usage).toEqual({
      input_tokens: 200, output_tokens: 40, cache_read_input_tokens: 60, cache_creation_input_tokens: 10,
    });
  });

  it("does not ask again when the reply only asks for a tool", async () => {
    const runner = vi.fn(() => Promise.resolve(codex("", [{ name: "get_weather", input_json: '{"city":"Paris"}' }])));
    const response = await new CodexCliProvider({ runner }).chat(request("gpt-5.4"));
    expect(response.stop_reason).toBe("tool_use");
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it("fails when the second reply is empty too", async () => {
    const runner = vi.fn(() => Promise.resolve(codex("  ")));
    await expect(new CodexCliProvider({ runner }).chat(request("gpt-5.4"))).rejects.toThrow(
      "Codex replied with no text and no tool call, twice.",
    );
    expect(runner).toHaveBeenCalledTimes(2);
  });
});

describe("GeminiCliProvider empty reply", () => {
  const tokens = { input: 130, prompt: 100, candidates: 15, total: 125, cached: 30, thoughts: 5, tool: 0 };
  const gemini = (response: string): CliRunResult =>
    ok(JSON.stringify({ session_id: "s-1", response, stats: { models: { "gemini-2.5-pro": { tokens } } } }));
  let home: string;

  beforeEach(() => {
    vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    home = mkdtempSync(join(tmpdir(), "tutti-gemini-empty-"));
  });
  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  it("asks again with the note and accepts a retried reply that asks for a tool", async () => {
    const runner = vi
      .fn<(invocation: CliInvocation) => Promise<CliRunResult>>()
      .mockResolvedValueOnce(gemini('{"text":""}'))
      .mockResolvedValueOnce(gemini('{"text":"","tool_calls":[{"name":"get_weather","input_json":"{\\"city\\":\\"Paris\\"}"}]}'));
    const response = await new GeminiCliProvider({ runner, home }).chat(request("gemini-2.5-pro"));
    expect(response.stop_reason).toBe("tool_use");
    expect(runner.mock.calls.at(1)?.[0].stdin.endsWith(`\n\n${CLI_EMPTY_REPLY_RETRY}`)).toBe(true);
    expect(response.usage).toEqual({ input_tokens: 200, output_tokens: 40, cache_read_input_tokens: 60 });
  });

  it("fails when the second reply is empty too", async () => {
    const runner = vi.fn(() => Promise.resolve(gemini('{"text":""}')));
    await expect(new GeminiCliProvider({ runner, home }).chat(request("gemini-2.5-pro"))).rejects.toThrow(
      "Gemini CLI replied with no text and no tool call, twice.",
    );
    expect(runner).toHaveBeenCalledTimes(2);
  });
});
