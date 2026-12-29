/**
 * Stream and usage details per provider: tool-call JSON assembled across
 * chunks, oversized or non-object arguments, usage in each provider's shape,
 * and OpenRouter's in-band errors.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatRequest, LLMProvider, StreamChunk } from "@tuttiai/types";

const anthropicCreate = vi.fn();
const openaiCreate = vi.fn();
const geminiStream = vi.fn();
const geminiGenerate = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: anthropicCreate };
  },
}));
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: openaiCreate } };
  },
}));
vi.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: class {
    getGenerativeModel() {
      return { generateContent: geminiGenerate, generateContentStream: geminiStream };
    }
  },
  SchemaType: { OBJECT: "object", STRING: "string", NUMBER: "number", INTEGER: "integer", BOOLEAN: "boolean", ARRAY: "array" },
}));

const { AnthropicProvider } = await import("../src/providers/anthropic.js");
const { OpenAIProvider } = await import("../src/providers/openai.js");
const { OpenRouterProvider } = await import("../src/providers/openrouter.js");
const { GeminiProvider } = await import("../src/providers/gemini.js");
const { AuthenticationError, ProviderError, RateLimitError } = await import("../src/errors.js");
const { MAX_TOOL_ARGS_CHARS, parseToolArgs } = await import("../src/providers/tool-args.js");

const request: ChatRequest = { model: "m", messages: [{ role: "user", content: "hi" }] };

async function* of(items: unknown[]): AsyncGenerator<unknown> {
  for (const item of items) yield item;
}

async function drain(provider: LLMProvider): Promise<StreamChunk[]> {
  const out: StreamChunk[] = [];
  for await (const chunk of provider.stream(request)) out.push(chunk);
  return out;
}

beforeEach(() => {
  for (const spy of [anthropicCreate, openaiCreate, geminiStream, geminiGenerate]) spy.mockReset();
});

describe("parseToolArgs", () => {
  it.each(["null", "[1,2]", '"text"', "5", "true"])("returns {} for valid JSON that is not an object: %s", (raw) => {
    expect(parseToolArgs(raw)).toEqual({});
  });

  it("returns {} for a string past the size limit, without parsing it", () => {
    const huge = '{"a":"' + "x".repeat(MAX_TOOL_ARGS_CHARS) + '"}';
    expect(parseToolArgs(huge)).toEqual({});
  });

  it("still parses an ordinary object", () => {
    expect(parseToolArgs('{"a":1}')).toEqual({ a: 1 });
  });
});

describe("Anthropic stream", () => {
  const start = { type: "message_start", message: { usage: { input_tokens: 5, output_tokens: 0 } } };

  it("assembles a tool call's JSON from fragments split mid-token", async () => {
    anthropicCreate.mockResolvedValue(of([
      start,
      { type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "t1", name: "go" } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: '{"ci' } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: 'ty":"Ams' } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: 'terdam","n":2}' } },
      { type: "content_block_stop", index: 1 },
      { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 7 } },
    ]));
    const out = await drain(new AnthropicProvider({ api_key: "k" }));
    expect(out.find((c) => c.type === "tool_use")?.tool?.input).toEqual({ city: "Amsterdam", n: 2 });
    expect(out.at(-1)).toMatchObject({ stop_reason: "tool_use", usage: { input_tokens: 5, output_tokens: 7 } });
  });

  it("passes an empty input for a tool call whose arguments run past the size limit", async () => {
    const piece = "x".repeat(200_000);
    anthropicCreate.mockResolvedValue(of([
      start,
      { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t1", name: "go" } },
      { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"a":"' } },
      ...Array.from({ length: 10 }, () => ({ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: piece } })),
      { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '"}' } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 1 } },
    ]));
    const out = await drain(new AnthropicProvider({ api_key: "k" }));
    expect(out.find((c) => c.type === "tool_use")?.tool?.input).toEqual({});
  });

  it("maps an overloaded_error event mid-stream to a retryable ProviderError with status 529", async () => {
    anthropicCreate.mockResolvedValue(of([
      start,
      { type: "error", error: { type: "overloaded_error", message: "Overloaded" } },
    ]));
    const err: unknown = await drain(new AnthropicProvider({ api_key: "k" })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as InstanceType<typeof ProviderError>).context["status"]).toBe(529);
  });

  it("maps an authentication_error event to AuthenticationError and a rate_limit_error to RateLimitError", async () => {
    anthropicCreate.mockResolvedValueOnce(of([{ type: "error", error: { type: "authentication_error", message: "no" } }]));
    anthropicCreate.mockResolvedValueOnce(of([{ type: "error", error: { type: "rate_limit_error", message: "slow" } }]));
    const provider = new AnthropicProvider({ api_key: "k" });
    await expect(drain(provider)).rejects.toBeInstanceOf(AuthenticationError);
    await expect(drain(provider)).rejects.toBeInstanceOf(RateLimitError);
  });

  it("reports cache token counts from message_start", async () => {
    anthropicCreate.mockResolvedValue(of([
      { type: "message_start", message: { usage: { input_tokens: 3, output_tokens: 0, cache_read_input_tokens: 40, cache_creation_input_tokens: 7 } } },
      { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 2 } },
    ]));
    const out = await drain(new AnthropicProvider({ api_key: "k" }));
    expect(out.at(-1)?.usage).toEqual({ input_tokens: 50, output_tokens: 2, cache_read_input_tokens: 40, cache_creation_input_tokens: 7 });
  });
});

describe.each([
  ["OpenAI", () => new OpenAIProvider({ api_key: "k" })],
  ["OpenRouter", () => new OpenRouterProvider({ api_key: "k" })],
])("%s stream", (_name, make) => {
  const toolDelta = (args: string, id?: string) => ({
    choices: [{ delta: { tool_calls: [{ index: 0, ...(id && { id }), function: { ...(id && { name: "go" }), arguments: args } }] }, finish_reason: null }],
  });

  it("assembles a tool call's JSON from fragments", async () => {
    openaiCreate.mockResolvedValue(of([
      toolDelta('{"ci', "c1"),
      toolDelta('ty":"Ams'),
      toolDelta('terdam"}'),
      { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
    ]));
    const out = await drain(make());
    expect(out.find((c) => c.type === "tool_use")?.tool).toEqual({ id: "c1", name: "go", input: { city: "Amsterdam" } });
    expect(out.at(-1)?.stop_reason).toBe("tool_use");
  });

  it("reads usage from the last choice chunk when the server sends no separate usage chunk", async () => {
    openaiCreate.mockResolvedValue(of([
      { choices: [{ delta: { content: "hi" }, finish_reason: null }] },
      { choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 21, completion_tokens: 4 } },
    ]));
    const out = await drain(make());
    expect(out.at(-1)?.usage).toMatchObject({ input_tokens: 21, output_tokens: 4 });
  });

  it("reports cached prompt tokens as part of the input", async () => {
    openaiCreate.mockResolvedValue(of([
      { choices: [{ delta: {}, finish_reason: "stop" }] },
      { choices: [], usage: { prompt_tokens: 100, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 64 } } },
    ]));
    const out = await drain(make());
    expect(out.at(-1)?.usage).toMatchObject({ input_tokens: 100, output_tokens: 3, cache_read_input_tokens: 64 });
  });

  it("passes an empty input for a JSON array in place of the arguments object", async () => {
    openaiCreate.mockResolvedValue(of([
      toolDelta("[1,2,3]", "c1"),
      { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
    ]));
    const out = await drain(make());
    expect(out.find((c) => c.type === "tool_use")?.tool?.input).toEqual({});
  });
});

describe("OpenAI chat", () => {
  it("throws a ProviderError when the response has no choices", async () => {
    openaiCreate.mockResolvedValue({ id: "x", choices: [], usage: { prompt_tokens: 1, completion_tokens: 0 } });
    await expect(new OpenAIProvider({ api_key: "k" }).chat(request)).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("OpenRouter in-band errors", () => {
  it("maps an error chunk mid-stream by its code", async () => {
    openaiCreate.mockResolvedValue(of([
      { choices: [{ delta: { content: "par" }, finish_reason: null }] },
      { error: { code: 429, message: "rate limited upstream" }, choices: [{ delta: {}, finish_reason: "error" }] },
    ]));
    await expect(drain(new OpenRouterProvider({ api_key: "k" }))).rejects.toBeInstanceOf(RateLimitError);
  });

  it("throws on a finish_reason of error even with no error body", async () => {
    openaiCreate.mockResolvedValue(of([{ choices: [{ delta: {}, finish_reason: "error" }] }]));
    await expect(drain(new OpenRouterProvider({ api_key: "k" }))).rejects.toBeInstanceOf(ProviderError);
  });

  it("maps a 200 response whose body is an error", async () => {
    openaiCreate.mockResolvedValue({ error: { code: 401, message: "No auth credentials found" } });
    await expect(new OpenRouterProvider({ api_key: "k" }).chat(request)).rejects.toBeInstanceOf(AuthenticationError);
  });

  it("throws on a chat reply whose finish_reason is error", async () => {
    openaiCreate.mockResolvedValue({
      id: "x",
      choices: [{ message: { content: "half" }, finish_reason: "error" }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
    await expect(new OpenRouterProvider({ api_key: "k" }).chat(request)).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("Gemini", () => {
  const key = { api_key: "AIza" + "x".repeat(35) };

  it("maps MAX_TOKENS to max_tokens on chat and stream", async () => {
    geminiGenerate.mockResolvedValue({
      response: { candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "cut" }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2 } },
    });
    expect((await new GeminiProvider(key).chat(request)).stop_reason).toBe("max_tokens");

    geminiStream.mockResolvedValue({
      stream: of([{ candidates: [{ content: { parts: [{ text: "cut" }] } }] }]),
      response: Promise.resolve({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 2 } }),
    });
    expect((await drain(new GeminiProvider(key))).at(-1)?.stop_reason).toBe("max_tokens");
  });

  it("does not crash on a candidate with no content, as a safety stop returns", async () => {
    geminiGenerate.mockResolvedValue({ response: { candidates: [{ finishReason: "SAFETY" }] } });
    const result = await new GeminiProvider(key).chat(request);
    expect(result.content).toEqual([]);

    geminiStream.mockResolvedValue({
      stream: of([{ candidates: [{ finishReason: "SAFETY" }] }]),
      response: Promise.resolve({ candidates: [{ finishReason: "SAFETY" }] }),
    });
    await expect(drain(new GeminiProvider(key))).resolves.toBeDefined();
  });

  it("maps a mid-stream failure reported by the aggregated response", async () => {
    geminiStream.mockResolvedValue({
      stream: of([]),
      response: Promise.reject(Object.assign(new Error("[503 Service Unavailable] overloaded"), { status: 503 })),
    });
    const err: unknown = await drain(new GeminiProvider(key)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as InstanceType<typeof ProviderError>).context["status"]).toBe(503);
  });

  it("reports cached content tokens as part of the input", async () => {
    geminiGenerate.mockResolvedValue({
      response: { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "ok" }] } }], usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 4, cachedContentTokenCount: 60 } },
    });
    expect((await new GeminiProvider(key).chat(request)).usage).toEqual({ input_tokens: 90, output_tokens: 4, cache_read_input_tokens: 60 });
  });

  it("maps a 429 with a retryDelay at stream start to RateLimitError", async () => {
    geminiStream.mockRejectedValue(Object.assign(new Error("quota"), { status: 429, errorDetails: [{ retryDelay: "17s" }] }));
    const err: unknown = await drain(new GeminiProvider(key)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as InstanceType<typeof RateLimitError>).retryAfter).toBe(17);
  });
});
