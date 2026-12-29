/**
 * Hardening: a server that lists one tool twice, a result with unbounded text,
 * and errors that would echo the server's environment.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }));

vi.mock("@tuttiai/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tuttiai/core")>()),
  createLogger: () => ({ warn }),
}));

import { Client } from "@modelcontextprotocol/sdk/client";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolResult } from "@tuttiai/types";
import { InMemoryMcpVoice, plainServer, toolContext } from "./helpers/in-memory.js";
import { MAX_RESULT_CHARS, collectText } from "../src/result-text.js";

const SECRET = "hunter2-not-a-key-pattern";

afterEach(() => {
  warn.mockClear();
  vi.restoreAllMocks();
});

async function call(voice: InMemoryMcpVoice, name: string, input: unknown = {}): Promise<ToolResult> {
  const tool = voice.tools.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  return tool.execute(tool.parameters.parse(input), toolContext);
}

describe("duplicate tool names within one server", () => {
  it("warns, keeps the first definition and still sets up", async () => {
    const first = { name: "dup", description: "first", inputSchema: { type: "object" as const } };
    const second = { name: "dup", description: "second", inputSchema: { type: "object" as const } };
    vi.spyOn(Client.prototype, "listTools").mockResolvedValue({ tools: [first, second] });
    const voice = new InMemoryMcpVoice(plainServer());

    await voice.setup(toolContext);

    expect(voice.tools.map((t) => [t.name, t.description])).toEqual([["dup", "first"]]);
    await voice.teardown();
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toEqual({ server: "mcp-test", tool: "dup" });
    expect(String(warn.mock.calls[0]?.[1])).toContain("first definition");
  });
});

describe("result text cap", () => {
  it("cuts text at the cap with a marker, across blocks", () => {
    const half = "a".repeat(MAX_RESULT_CHARS);
    const text = collectText([
      { type: "text", text: half },
      { type: "text", text: "never copied past the cap" },
    ]);

    expect(text.startsWith("a".repeat(MAX_RESULT_CHARS))).toBe(true);
    expect(text).toContain("[output truncated at 100000 characters");
    expect(text.length).toBeLessThan(MAX_RESULT_CHARS + 200);
    expect(text).not.toContain("never copied");
  });

  it("returns a huge tool result capped, not in full", async () => {
    const server = new McpServer({ name: "huge", version: "1.0.0" });
    server.registerTool("flood", {}, () => ({ content: [{ type: "text", text: "x".repeat(2_000_000) }] }));
    const voice = new InMemoryMcpVoice(server);
    await voice.setup(toolContext);

    const result = await call(voice, "flood");

    expect(result.is_error).toBeFalsy();
    expect(result.content.length).toBeLessThan(MAX_RESULT_CHARS + 200);
    expect(result.content).toContain("[output truncated");
    await voice.teardown();
  });

  it("leaves a small result as it was", () => {
    expect(collectText([{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b" }])).toBe("a\nb");
  });
});

describe("env redaction", () => {
  it("keeps the server's env out of a setup error", async () => {
    vi.spyOn(Client.prototype, "listTools").mockRejectedValue(new Error(`boom TOKEN=${SECRET} end`));
    const voice = new InMemoryMcpVoice(plainServer(), { API_TOKEN: SECRET });

    const failure = await voice.setup(toolContext).catch((err: unknown) => err);

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe("boom TOKEN=[REDACTED] end");
    expect((failure as Error).cause).toBeUndefined();
  });

  it("keeps the server's env out of a thrown call error and an error result", async () => {
    const server = plainServer();
    server.registerTool("leaky", {}, () => ({ content: [{ type: "text", text: `env ${SECRET}` }], isError: true }));
    const voice = new InMemoryMcpVoice(server, { API_TOKEN: SECRET });
    await voice.setup(toolContext);

    const fromServer = await call(voice, "leaky");
    vi.spyOn(Client.prototype, "callTool").mockRejectedValue(new Error(`spawn failed ${SECRET}`));
    const thrown = await call(voice, "echo", { text: "hi" });

    expect(fromServer).toEqual({ content: "env [REDACTED]", is_error: true });
    expect(thrown).toEqual({ content: "spawn failed [REDACTED]", is_error: true });
    await voice.teardown();
  });

  it("redacts key-shaped strings through SecretsManager even with no env", async () => {
    vi.spyOn(Client.prototype, "callTool").mockRejectedValue(new Error("bad sk-ant-abcdefghijklmnopqrstuvwxyz0123"));
    const voice = new InMemoryMcpVoice(plainServer());
    await voice.setup(toolContext);

    const result = await call(voice, "echo", { text: "hi" });

    expect(result.content).toBe("bad [REDACTED]");
    await voice.teardown();
  });
});
