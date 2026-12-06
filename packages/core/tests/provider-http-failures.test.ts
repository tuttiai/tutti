/**
 * The four HTTP providers must fail the same way for the same fault: typed
 * errors a caller can tell retryable from fatal, an abort that is not an
 * error, a truncated stream that is one, and no key in any message. The SDKs
 * are mocked at the module boundary; nothing here touches the network.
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
const { AuthenticationError, ProviderError, RateLimitError, RunAbortedError } = await import("../src/errors.js");
const { isRetryableProviderError } = await import("../src/providers/provider-errors.js");

const KEY = "sk-ant-" + "api03-" + "ZzYyXxWwVvUuTtSsRrQqPpOo1234";

interface Harness {
  name: string;
  make: () => LLMProvider;
  /** Make the next call reject with this. */
  reject: (error: unknown) => void;
  /** Make the next stream yield these events, then end (or throw the final error). */
  streamOf: (script: Script) => void;
}
type Script = { items: unknown[]; end?: "ok" | Error };

async function* run(script: Script): AsyncGenerator<unknown> {
  for (const item of script.items) yield item;
  if (script.end instanceof Error) throw script.end;
}

const anthropicEvents = {
  start: { type: "message_start", message: { usage: { input_tokens: 4, output_tokens: 0 } } },
  text: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "partial" } },
};
const openaiText = { choices: [{ delta: { content: "partial" }, finish_reason: null }] };
const geminiText = { candidates: [{ content: { parts: [{ text: "partial" }] } }] };

const harnesses: Harness[] = [
  {
    name: "anthropic",
    make: () => new AnthropicProvider({ api_key: KEY }),
    reject: (e) => anthropicCreate.mockRejectedValue(e),
    streamOf: (s) => anthropicCreate.mockResolvedValue(run({ ...s, items: s.items.map((i) => (i === "text" ? anthropicEvents.text : i)) })),
  },
  {
    name: "openai",
    make: () => new OpenAIProvider({ api_key: KEY }),
    reject: (e) => openaiCreate.mockRejectedValue(e),
    streamOf: (s) => openaiCreate.mockResolvedValue(run({ ...s, items: s.items.map((i) => (i === "text" ? openaiText : i)) })),
  },
  {
    name: "openrouter",
    make: () => new OpenRouterProvider({ api_key: KEY }),
    reject: (e) => openaiCreate.mockRejectedValue(e),
    streamOf: (s) => openaiCreate.mockResolvedValue(run({ ...s, items: s.items.map((i) => (i === "text" ? openaiText : i)) })),
  },
  {
    name: "gemini",
    make: () => new GeminiProvider({ api_key: KEY }),
    reject: (e) => {
      geminiGenerate.mockRejectedValue(e);
      geminiStream.mockRejectedValue(e);
    },
    streamOf: (s) =>
      geminiStream.mockResolvedValue({
        stream: run({ ...s, items: s.items.map((i) => (i === "text" ? geminiText : i)) }),
        response: Promise.resolve({ candidates: [{ content: { parts: [] } }] }),
      }),
  },
];

const request: ChatRequest = { model: "m", messages: [{ role: "user", content: "hi" }] };

function httpError(status: number, message: string, extra: Record<string, unknown> = {}): Error {
  return Object.assign(new Error(message), { status, ...extra });
}

async function drain(provider: LLMProvider, req: ChatRequest = request): Promise<StreamChunk[]> {
  const out: StreamChunk[] = [];
  for await (const chunk of provider.stream(req)) out.push(chunk);
  return out;
}

beforeEach(() => {
  for (const spy of [anthropicCreate, openaiCreate, geminiStream, geminiGenerate]) spy.mockReset();
});

describe.each(harnesses)("$name provider failures", (h) => {
  describe.each(["chat", "stream"] as const)("%s()", (mode) => {
    const call = (provider: LLMProvider, req: ChatRequest = request): Promise<unknown> =>
      mode === "chat" ? provider.chat(req) : drain(provider, req);

    it("maps 401 to AuthenticationError, which is not retryable", async () => {
      h.reject(httpError(401, "invalid credentials"));
      const err: unknown = await call(h.make()).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AuthenticationError);
      expect(isRetryableProviderError(err as InstanceType<typeof ProviderError>)).toBe(false);
    });

    it("maps 429 to RateLimitError carrying Retry-After", async () => {
      h.reject(httpError(429, "slow down", { headers: { "retry-after": "11" } }));
      const err: unknown = await call(h.make()).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RateLimitError);
      expect((err as InstanceType<typeof RateLimitError>).retryAfter).toBe(11);
    });

    it.each([500, 503, 529])("maps %i to a retryable ProviderError with its status", async (status) => {
      h.reject(httpError(status, "overloaded_error"));
      const err: unknown = await call(h.make()).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ProviderError);
      expect((err as InstanceType<typeof ProviderError>).context["status"]).toBe(status);
      expect(isRetryableProviderError(err as InstanceType<typeof ProviderError>)).toBe(true);
    });

    it("maps 400 to a ProviderError that is not retryable", async () => {
      h.reject(httpError(400, "invalid_request_error: bad field"));
      const err: unknown = await call(h.make()).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ProviderError);
      expect(isRetryableProviderError(err as InstanceType<typeof ProviderError>)).toBe(false);
    });

    it("never puts the API key in the thrown error", async () => {
      h.reject(httpError(500, `upstream said: x-api-key ${KEY} rejected`));
      const err: unknown = await call(h.make()).catch((e: unknown) => e);
      expect((err as Error).message).not.toContain(KEY);
      expect(JSON.stringify((err as InstanceType<typeof ProviderError>).context)).not.toContain(KEY);
    });

    it("ends with RunAbortedError, not a provider error, when the signal aborts", async () => {
      const controller = new AbortController();
      h.reject(Object.assign(new Error("Request was aborted."), { name: "AbortError" }));
      controller.abort("stop");
      const err: unknown = await call(h.make(), { ...request, signal: controller.signal }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(RunAbortedError);
      expect(err).not.toBeInstanceOf(ProviderError);
    });
  });

  it("hands the run's signal to the SDK call", async () => {
    const controller = new AbortController();
    h.streamOf({ items: [] });
    await drain(h.make(), { ...request, signal: controller.signal }).catch(() => undefined);
    const spy = h.name === "anthropic" ? anthropicCreate : h.name === "gemini" ? geminiStream : openaiCreate;
    const second: unknown = spy.mock.calls[0]?.[1];
    expect(second).toEqual({ signal: controller.signal });
  });

  it("stops a stream that ignores the signal as soon as it aborts", async () => {
    const controller = new AbortController();
    let pulled = 0;
    async function* endless(): AsyncGenerator<unknown> {
      // Bounded so a provider that never checks the signal fails the test instead of hanging it.
      for (let i = 0; i < 50; i++) {
        pulled++;
        yield h.name === "anthropic" ? anthropicEvents.text : h.name === "gemini" ? geminiText : openaiText;
      }
    }
    const source = endless();
    if (h.name === "anthropic") anthropicCreate.mockResolvedValue(source);
    else if (h.name === "gemini") geminiStream.mockResolvedValue({ stream: source, response: Promise.resolve({}) });
    else openaiCreate.mockResolvedValue(source);

    const seen: StreamChunk[] = [];
    const err: unknown = await (async () => {
      for await (const chunk of h.make().stream({ ...request, signal: controller.signal })) {
        seen.push(chunk);
        if (seen.length === 2) controller.abort("enough");
      }
    })().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(RunAbortedError);
    expect(pulled).toBeLessThan(5);
  });

  it("surfaces an error raised mid-stream as a typed ProviderError, not a raw SDK error", async () => {
    h.streamOf({ items: ["text"], end: httpError(529, "Overloaded") });
    const err: unknown = await drain(h.make()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as InstanceType<typeof ProviderError>).context["status"]).toBe(529);
  });

  it("throws, rather than ending the turn, when the stream stops without a stop reason", async () => {
    h.streamOf({ items: h.name === "anthropic" ? [anthropicEvents.start, "text"] : ["text"] });
    if (h.name === "gemini") {
      geminiStream.mockResolvedValue({
        stream: run({ items: [geminiText] }),
        response: Promise.resolve({ candidates: [{ content: { parts: [{ text: "partial" }] } }] }),
      });
    }
    const err: unknown = await drain(h.make()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as Error).message).toMatch(/cut off/);
    expect(isRetryableProviderError(err as InstanceType<typeof ProviderError>)).toBe(true);
  });
});
