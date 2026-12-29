/**
 * Unit tests for {@link GeminiCliProvider}. The runner is injected, so no CLI
 * is started and no Google account is touched; it reads the per-call system
 * prompt while the call is in flight, since it is removed afterwards.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest, StreamChunk } from "@tuttiai/types";

import { AuthenticationError, ProviderError, RateLimitError, RunAbortedError } from "../src/errors.js";
import type { CliInvocation, CliRunResult } from "../src/providers/cli-process.js";
import { GeminiCliProvider } from "../src/providers/gemini-cli.js";

const tool = { name: "get_weather", description: "Weather.", input_schema: { type: "object" } };
const request: ChatRequest = {
  model: "gemini-2.5-pro",
  system: "You are a weather agent.",
  messages: [{ role: "user", content: "Weather in Paris?" }],
  tools: [tool],
};

interface Seen { invocation: CliInvocation; system: string; systemPath: string }
let seen: Seen[];
let home: string;
let next: () => CliRunResult;

const output = (response: string, models: object = {}): CliRunResult => ({
  exit_code: 0,
  stdout: JSON.stringify({ session_id: "s-1", response, stats: { models } }),
  stderr: "",
  timed_out: false,
});
const tokens = { input: 130, prompt: 100, candidates: 15, total: 125, cached: 30, thoughts: 5, tool: 0 };
const failure = (code: number, message: string, exit_code = code % 256): CliRunResult => ({
  exit_code, stdout: JSON.stringify({ error: { type: "Error", message, code } }), stderr: "", timed_out: false,
});

function provider(): GeminiCliProvider {
  const runner = vi.fn((invocation: CliInvocation): Promise<CliRunResult> => {
    const systemPath = invocation.env?.["GEMINI_SYSTEM_MD"] ?? "";
    seen.push({ invocation, system: readFileSync(systemPath, "utf8"), systemPath });
    return Promise.resolve(next());
  });
  return new GeminiCliProvider({ runner, home });
}

beforeEach(() => {
  seen = [];
  home = mkdtempSync(join(tmpdir(), "tutti-gemini-test-"));
  next = () => output('{"text":"Sunny."}', { "gemini-2.5-pro": { tokens } });
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

describe("GeminiCliProvider.chat", () => {
  it("builds the headless argv with a model, the deny-all policy and no MCP or extensions", async () => {
    await provider().chat(request);
    const args = seen[0]?.invocation.args ?? [];
    expect(args).toEqual([
      "-o", "json", "-m", "gemini-2.5-pro", "--policy", join(home, ".gemini", "tutti-deny-all.toml"),
      "--allowed-mcp-server-names", "none", "-e", "none", "-p", " ",
    ]);
    expect(seen[0]?.invocation.command).toBe("gemini");
    expect(seen[0]?.invocation.stdin).toContain("Weather in Paris?");
  });

  it("owns its home: sets GEMINI_CLI_HOME, the system prompt and workspace trust", async () => {
    await provider().chat(request);
    const env = seen[0]?.invocation.env;
    expect(env).toEqual({
      GEMINI_CLI_HOME: home,
      GEMINI_SYSTEM_MD: seen[0]?.systemPath,
      GEMINI_CLI_TRUST_WORKSPACE: "true",
    });
    expect(seen[0]?.system).toMatch(/^You are a weather agent\.\n\n# How to reply/);
  });

  it("writes the settings and the deny-all policy under <home>/.gemini", async () => {
    await provider().chat(request);
    const dir = join(home, ".gemini");
    expect(readdirSync(dir).sort()).toEqual(["settings.json", "tutti-deny-all.toml"]);
    expect(JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"))).toMatchObject({
      security: { auth: { selectedType: "oauth-personal" } },
      tools: { core: [] },
      mcp: { allowed: ["__none__"] },
      privacy: { usageStatisticsEnabled: false },
    });
    expect(readFileSync(join(dir, "tutti-deny-all.toml"), "utf8")).toBe(
      '[[rule]]\ntoolName = "*"\ndecision = "deny"\npriority = 999\n',
    );
  });

  it("removes the per-call system prompt and directory afterwards, even on failure", async () => {
    await provider().chat(request);
    expect(existsSync(seen[0]?.systemPath ?? "")).toBe(false);
    expect(existsSync(seen[0]?.invocation.cwd ?? "")).toBe(false);
    next = () => failure(500, "boom");
    await expect(provider().chat(request)).rejects.toBeInstanceOf(ProviderError);
    expect(existsSync(seen[1]?.systemPath ?? "")).toBe(false);
  });

  it("sums usage over models: prompt as input, cached as cache read, candidates plus thoughts as output", async () => {
    next = () => output('{"text":"x"}', { a: { tokens }, b: { tokens } });
    const response = await provider().chat(request);
    expect(response.usage).toEqual({ input_tokens: 200, output_tokens: 40, cache_read_input_tokens: 60 });
    expect(response.id).toBe("s-1");
  });

  it("parses a fenced reply and mints gemini-prefixed tool ids", async () => {
    next = () => output('```json\n{"text":"","tool_calls":[{"name":"get_weather","input_json":"{\\"city\\":\\"Paris\\"}"}]}\n```');
    const response = await provider().chat(request);
    expect(response.stop_reason).toBe("tool_use");
    expect(response.content[0]).toMatchObject({ type: "tool_use", input: { city: "Paris" } });
    expect(JSON.stringify(response.content)).toMatch(/toolu_gm_/);
  });

  it.each([
    ["prose", "I am not going to answer in JSON."],
    ["an unknown tool", '{"text":"","tool_calls":[{"name":"nope","input_json":"{}"}]}'],
    ["bad input_json", '{"text":"","tool_calls":[{"name":"get_weather","input_json":"{"}]}'],
  ])("fails with a ProviderError for %s", async (_name, text) => {
    next = () => output(text);
    await expect(provider().chat(request)).rejects.toThrow(/did not follow the reply protocol/);
  });

  it("shows media as a note, never attaches it", async () => {
    const data = Buffer.from("x").toString("base64");
    await provider().chat({
      ...request,
      messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "s", media: [{ type: "image", media_type: "image/png", data }] }] }],
    });
    expect(seen[0]?.invocation.stdin).toMatch(/was not shown/);
    expect(seen[0]?.invocation.args.join(" ")).not.toContain("@");
  });

  it("requires a model", async () => {
    await expect(provider().chat({ ...request, model: "" })).rejects.toBeInstanceOf(ProviderError);
  });

  it("passes the signal and rethrows an aborted run", async () => {
    const controller = new AbortController();
    next = () => ({ exit_code: null, stdout: "", stderr: "", timed_out: false, aborted: true });
    await expect(provider().chat({ ...request, signal: controller.signal })).rejects.toBeInstanceOf(RunAbortedError);
    expect(seen[0]?.invocation.signal).toBe(controller.signal);
  });
});

describe("GeminiCliProvider errors", () => {
  it.each([401, 403, 41])("maps error.code %i to AuthenticationError", async (code) => {
    next = () => failure(code, "denied");
    await expect(provider().chat(request)).rejects.toBeInstanceOf(AuthenticationError);
  });

  it("maps 429 to RateLimitError", async () => {
    next = () => failure(429, "quota");
    await expect(provider().chat(request)).rejects.toBeInstanceOf(RateLimitError);
  });

  it("maps exit 41 with empty stdout and the manual-authorization notice to a sign-in hint", async () => {
    next = () => ({
      exit_code: 41, stdout: "", timed_out: false,
      stderr: "Manual authorization is required but the current session is non-interactive. Please run gemini once.",
    });
    const error = await provider().chat(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AuthenticationError);
    expect(error).toMatchObject({ message: expect.stringMatching(/GEMINI_CLI_HOME=<home> gemini/) as string });
  });

  it("falls back to the exit code when stdout is empty (173 is 429)", async () => {
    next = () => ({ exit_code: 173, stdout: "", stderr: "", timed_out: false });
    await expect(provider().chat(request)).rejects.toBeInstanceOf(RateLimitError);
  });

  it("maps other failures to a ProviderError, redacting secrets", async () => {
    next = () => failure(500, "server said sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789");
    const error = await provider().chat(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).not.toMatchObject({ message: expect.stringContaining("abcdefghijklmnop") as string });
  });

  it("hints at the install command when the binary is missing", async () => {
    next = () => ({ exit_code: null, stdout: "", stderr: "", timed_out: false, spawn_error: Object.assign(new Error("x"), { code: "ENOENT" }) });
    await expect(provider().chat(request)).rejects.toThrow(/npm install -g @google\/gemini-cli/);
  });

  it("reports a timeout", async () => {
    next = () => ({ exit_code: null, stdout: "", stderr: "", timed_out: true });
    await expect(provider().chat(request)).rejects.toThrow(/timeout_ms/);
  });
});

describe("GeminiCliProvider.stream", () => {
  it("yields the finished reply once, then usage", async () => {
    const chunks: StreamChunk[] = [];
    for await (const chunk of provider().stream(request)) chunks.push(chunk);
    expect(chunks.map((c) => c.type)).toEqual(["text", "usage"]);
  });
});
