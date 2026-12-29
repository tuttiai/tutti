import { AuthenticationError, ProviderError } from "@tuttiai/core";
import type { ChatRequest, ChatResponse, LLMProvider, StreamChunk } from "@tuttiai/types";
import { describe, expect, it } from "vitest";
import { SmartProvider } from "../src/smart-provider.js";
import type { Tier } from "../src/types.js";

const REPLY: ChatResponse = {
  id: "msg-1",
  content: [{ type: "text", text: "ok" }],
  stop_reason: "end_turn",
  usage: { input_tokens: 1, output_tokens: 1 },
};

class StubProvider implements LLMProvider {
  calls: ChatRequest[] = [];
  constructor(private readonly failure?: Error) {}

  chat(req: ChatRequest): Promise<ChatResponse> {
    this.calls.push(req);
    return this.failure ? Promise.reject(this.failure) : Promise.resolve(REPLY);
  }

  async *stream(_req: ChatRequest): AsyncGenerator<StreamChunk> {
    // Unused in these tests, present to satisfy the LLMProvider interface.
  }
}

const PROMPT: ChatRequest = { messages: [{ role: "user", content: "hello there" }] };

function tier(name: Tier, provider: LLMProvider, model: string) {
  return { tier: name, provider, model };
}

describe("SmartProvider fallback", () => {
  it("does not retry an authentication failure on a fallback that shares the provider", async () => {
    const shared = new StubProvider(new AuthenticationError("anthropic"));
    const router = new SmartProvider({
      tiers: [tier("small", shared, "small-m"), tier("fallback", shared, "fallback-m")],
    });

    await expect(router.chat(PROMPT)).rejects.toBeInstanceOf(AuthenticationError);
    expect(shared.calls).toHaveLength(1);
  });

  it("does not retry a 400 bad request on a fallback that shares the provider", async () => {
    const shared = new StubProvider(new ProviderError("bad request", { provider: "x", status: 400 }));
    const router = new SmartProvider({
      tiers: [tier("small", shared, "small-m"), tier("fallback", shared, "fallback-m")],
    });

    await expect(router.chat(PROMPT)).rejects.toBeInstanceOf(ProviderError);
    expect(shared.calls).toHaveLength(1);
  });

  it("still falls back on an authentication failure when the fallback is a different provider", async () => {
    const primary = new StubProvider(new AuthenticationError("anthropic"));
    const backup = new StubProvider();
    const router = new SmartProvider({
      tiers: [tier("small", primary, "small-m"), tier("fallback", backup, "fallback-m")],
    });

    await router.chat(PROMPT);

    expect(backup.calls).toHaveLength(1);
  });
});

describe("SmartProvider classification", () => {
  it("routes to the medium tier when the LLM classifier call fails", async () => {
    const classifier = new StubProvider(new Error("classifier rate limited"));
    const small = new StubProvider();
    const medium = new StubProvider();
    const router = new SmartProvider({
      tiers: [tier("small", small, "small-m"), tier("medium", medium, "medium-m")],
      classifier: "llm",
      classifier_provider: { provider: classifier, model: "classify-m" },
    });

    await router.chat(PROMPT);

    expect(medium.calls).toHaveLength(1);
    expect(router.getLastDecision()?.tier).toBe("medium");
  });
});

describe("SmartProvider tier resolution", () => {
  it("uses the strongest configured tier when 'large' is wanted but not configured", async () => {
    const small = new StubProvider();
    const medium = new StubProvider();
    const router = new SmartProvider({
      tiers: [tier("small", small, "small-m"), tier("medium", medium, "medium-m")],
      policy: "quality-first",
    });

    await router.chat(PROMPT);

    expect(medium.calls).toHaveLength(1);
    expect(small.calls).toHaveLength(0);
  });
});
