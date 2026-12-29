/**
 * Unit tests for {@link CodexCliProvider}. The runner is injected, so no CLI
 * is started; it reads the per-call files while the call is in flight, since
 * they are removed afterwards.
 */
import { existsSync, readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest, StreamChunk } from "@tuttiai/types";

import { AuthenticationError, ProviderError, RateLimitError, RunAbortedError } from "../src/errors.js";
import { logger } from "../src/logger.js";
import type { CliInvocation, CliRunResult } from "../src/providers/cli-process.js";
import { CODEX_CLI_PINNED_VERSION, PLAIN_MODEL_FLAGS } from "../src/providers/codex-cli-args.js";
import { CodexCliProvider } from "../src/providers/codex-cli.js";

const tool = { name: "get_weather", description: "Weather.", input_schema: { type: "object" } };
const request: ChatRequest = {
  model: "gpt-5.4",
  system: "You are a weather agent.",
  messages: [{ role: "user", content: "Weather in Paris?" }],
  tools: [tool],
};

interface Seen { invocation: CliInvocation; schema: string; instructions: string; files: string[] }
let seen: Seen[];
let next: (invocation: CliInvocation) => CliRunResult;

const line = (event: unknown): string => `${JSON.stringify(event)}\n`;
const message = (reply: unknown): string =>
  line({ type: "item.completed", item: { type: "agent_message", text: typeof reply === "string" ? reply : JSON.stringify(reply) } });
const completed = line({
  type: "turn.completed",
  usage: { input_tokens: 100, cached_input_tokens: 30, cache_write_input_tokens: 5, output_tokens: 20, reasoning_output_tokens: 8 },
});
const ok = (stdout: string): CliRunResult => ({ exit_code: 0, stdout, stderr: "", timed_out: false });

function arg(flag: string): string | undefined {
  const args = seen.at(-1)?.invocation.args ?? [];
  return args.at(args.indexOf(flag) + 1);
}

function provider(options: { codex_home?: string } = {}): CodexCliProvider {
  const runner = vi.fn((invocation: CliInvocation): Promise<CliRunResult> => {
    const args = invocation.args;
    const read = (flag: string): string => readFileSync(args.at(args.indexOf(flag) + 1) ?? "", "utf8");
    const instructions = (args.find((a) => a.startsWith("model_instructions_file=")) ?? "").slice("model_instructions_file=".length);
    const files = [args.at(args.indexOf("--output-schema") + 1) ?? "", JSON.parse(instructions) as string];
    seen.push({ invocation, schema: read("--output-schema"), instructions: readFileSync(files[1] ?? "", "utf8"), files });
    return Promise.resolve(next(invocation));
  });
  return new CodexCliProvider({ runner, ...options });
}

beforeEach(() => {
  seen = [];
  next = () => ok(message({ text: "Sunny.", tool_calls: [] }) + completed);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("CodexCliProvider.chat", () => {
  it("runs codex exec as a plain model with the prompt on stdin", async () => {
    await provider().chat(request);
    const { invocation } = seen[0] ?? { invocation: undefined };
    expect(invocation?.command).toBe("codex");
    expect(invocation?.args.slice(0, PLAIN_MODEL_FLAGS.length)).toEqual([...PLAIN_MODEL_FLAGS]);
    expect(invocation?.args).not.toContain("-");
    expect(arg("-m")).toBe("gpt-5.4");
    expect(invocation?.stdin).toContain("Weather in Paris?");
    expect(invocation?.stdin).toContain('"name":"get_weather"');
    expect(PLAIN_MODEL_FLAGS).toEqual(expect.arrayContaining(["--ephemeral", "--ignore-user-config", "shell_tool", 'approval_policy="never"']));
    expect(CODEX_CLI_PINNED_VERSION).toBe("0.180.0");
  });

  it("writes the system prompt and the strict schema to per-call files, removed afterwards", async () => {
    await provider().chat(request);
    const call = seen[0];
    expect(call?.instructions).toMatch(/^You are a weather agent\.\n\n# How to reply/);
    expect(call?.schema).toContain('"input_json":{"type":"string"}');
    expect(call?.schema).toContain('"enum":["get_weather"]');
    for (const file of call?.files ?? []) expect(existsSync(file)).toBe(false);
    expect(existsSync(call?.invocation.cwd ?? "")).toBe(false);
  });

  it("removes the temp files when the call fails", async () => {
    next = () => ({ exit_code: 1, stdout: "", stderr: "boom", timed_out: false });
    await expect(provider().chat(request)).rejects.toBeInstanceOf(ProviderError);
    for (const file of seen[0]?.files ?? []) expect(existsSync(file)).toBe(false);
  });

  it("runs in an empty private directory", async () => {
    await provider().chat(request);
    expect(seen[0]?.invocation.cwd).toMatch(/tutti-cli-/);
  });

  it("maps text, usage and the cached tokens onto the response", async () => {
    const response = await provider().chat(request);
    expect(response.content).toEqual([{ type: "text", text: "Sunny." }]);
    expect(response.stop_reason).toBe("end_turn");
    expect(response.usage).toEqual({
      input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 5,
    });
  });

  it("uses the last agent_message and skips noise and unparseable lines", async () => {
    next = () => ok(
      "not json\n" +
        line({ type: "item.completed", item: { type: "error", severity: "warning", message: "hm" } }) +
        message({ text: "first", tool_calls: [] }) +
        line({ type: "thread.started" }) +
        message({ text: "last", tool_calls: [] }) +
        completed,
    );
    expect((await provider().chat(request)).content).toEqual([{ type: "text", text: "last" }]);
  });

  it("turns tool calls into tool_use blocks with codex-prefixed ids", async () => {
    next = () => ok(message({ text: "", tool_calls: [{ name: "get_weather", input_json: '{"city":"Paris"}' }] }) + completed);
    const response = await provider().chat(request);
    expect(response.stop_reason).toBe("tool_use");
    expect(response.content[0]).toMatchObject({ type: "tool_use", name: "get_weather", input: { city: "Paris" } });
    expect(JSON.stringify(response.content)).toMatch(/toolu_cx_/);
  });

  it.each([
    ["an unknown tool", { text: "", tool_calls: [{ name: "nope", input_json: "{}" }] }],
    ["bad input_json", { text: "", tool_calls: [{ name: "get_weather", input_json: "{" }] }],
    ["a non-object input_json", { text: "", tool_calls: [{ name: "get_weather", input_json: "5" }] }],
  ])("fails with a ProviderError for %s", async (_name, reply) => {
    next = () => ok(message(reply) + completed);
    await expect(provider().chat(request)).rejects.toThrow(/reply protocol/);
  });

  it("requires a model", async () => {
    await expect(provider().chat({ ...request, model: "" })).rejects.toBeInstanceOf(ProviderError);
  });

  it("sets CODEX_HOME for the child only when the option is given", async () => {
    await provider().chat(request);
    expect(seen[0]?.invocation.env).toBeUndefined();
    await provider({ codex_home: "/login" }).chat(request);
    expect(seen[1]?.invocation.env).toEqual({ CODEX_HOME: "/login" });
  });

  it("attaches images as -i=<path> and notes PDFs", async () => {
    const png = Buffer.from("png-bytes").toString("base64");
    const withMedia: ChatRequest = {
      ...request,
      messages: [
        { role: "user", content: "see" },
        {
          role: "user",
          content: [{
            type: "tool_result", tool_use_id: "t1", content: "shot",
            media: [
              { type: "image", media_type: "image/png", data: png },
              { type: "document", media_type: "application/pdf", data: png },
            ],
          }],
        },
      ],
    };
    await provider().chat(withMedia);
    const image = (seen[0]?.invocation.args ?? []).find((a) => a.startsWith("-i="));
    expect(image).toMatch(/image-0\.png$/);
    expect(seen[0]?.invocation.stdin).toContain("Attachment 1");
    expect(seen[0]?.invocation.stdin).toMatch(/application\/pdf.*was not shown/);
  });

  it("passes the abort signal and rethrows an aborted run", async () => {
    const controller = new AbortController();
    next = () => ({ exit_code: null, stdout: "", stderr: "", timed_out: false, aborted: true });
    await expect(provider().chat({ ...request, signal: controller.signal })).rejects.toBeInstanceOf(RunAbortedError);
    expect(seen[0]?.invocation.signal).toBe(controller.signal);
  });

  it("warns once at construction when CODEX_API_KEY is set", () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.stubEnv("CODEX_API_KEY", "set-for-test");
    provider();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("CodexCliProvider errors", () => {
  const fail = (stdout: string, stderr = "", exit_code = 1): CliRunResult => ({ exit_code, stdout, stderr, timed_out: false });
  const failed = (message: string): CliRunResult =>
    fail(line({ type: "error", message }) + line({ type: "turn.failed", error: { message } }));

  it("maps a missing login to AuthenticationError with a sign-in hint", async () => {
    next = () => fail("", "Error: Not logged in. Run `codex login` or set CODEX_API_KEY.");
    const error = await provider().chat(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AuthenticationError);
    expect(error).toMatchObject({ message: expect.stringMatching(/codex login/) as string });
  });

  it.each(["401 Unauthorized", "unexpected status 401"])("maps %s to AuthenticationError", async (message) => {
    next = () => failed(message);
    await expect(provider().chat(request)).rejects.toBeInstanceOf(AuthenticationError);
  });

  it("tells the user to renew the login after refresh_token_reused", async () => {
    next = () => failed("refresh_token_reused");
    await expect(provider().chat(request)).rejects.toThrow(/renewed/);
  });

  it.each(["You hit your usage limit", "429 Too Many Requests", "rate limit reached"])("maps %s to RateLimitError", async (m) => {
    next = () => failed(m);
    await expect(provider().chat(request)).rejects.toBeInstanceOf(RateLimitError);
  });

  it("maps anything else to a ProviderError with a hint, redacting secrets", async () => {
    next = () => failed("model exploded sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789");
    const error = await provider().chat(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ message: expect.stringMatching(/codex login status/) as string });
    expect(error).not.toMatchObject({ message: expect.stringContaining("abcdefghijklmnop") as string });
  });

  it("hints at the install command when the binary is missing", async () => {
    next = () => ({ exit_code: null, stdout: "", stderr: "", timed_out: false, spawn_error: Object.assign(new Error("x"), { code: "ENOENT" }) });
    await expect(provider().chat(request)).rejects.toThrow(/npm install -g @openai\/codex/);
  });

  it("reports a timeout", async () => {
    next = () => ({ exit_code: null, stdout: "", stderr: "", timed_out: true });
    await expect(provider().chat(request)).rejects.toThrow(/timeout_ms/);
  });

  it("fails when a clean exit printed no agent message", async () => {
    next = () => ok(completed);
    await expect(provider().chat(request)).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("CodexCliProvider.stream", () => {
  it("yields the finished reply once, then usage", async () => {
    const chunks: StreamChunk[] = [];
    for await (const chunk of provider().stream(request)) chunks.push(chunk);
    expect(chunks.map((c) => c.type)).toEqual(["text", "usage"]);
  });
});
