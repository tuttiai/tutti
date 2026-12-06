import { ProviderError } from "@tuttiai/core";
import type { ChatRequest, ChatResponse, LLMProvider, StreamChunk } from "@tuttiai/types";
import { describe, expect, it } from "vitest";
import { SmartProvider } from "../src/smart-provider.js";
import type { ModelTier, Tier } from "../src/types.js";

const REPLY: ChatResponse = {
  id: "msg-1",
  content: [{ type: "text", text: "ok" }],
  stop_reason: "end_turn",
  usage: { input_tokens: 1, output_tokens: 1 },
};

class StubProvider implements LLMProvider {
  calls = 0;
  constructor(private readonly failure?: Error) {}

  chat(_req: ChatRequest): Promise<ChatResponse> {
    this.calls += 1;
    return this.failure ? Promise.reject(this.failure) : Promise.resolve(REPLY);
  }

  async *stream(_req: ChatRequest): AsyncGenerator<StreamChunk> {
    // Present to satisfy LLMProvider; unused here.
  }
}

const PROMPT: ChatRequest = { messages: [{ role: "user", content: "hello there" }] };

function tier(name: Tier, provider: LLMProvider, model: string): ModelTier {
  return { tier: name, provider, model };
}

describe("SmartProvider observer hooks", () => {
  it("still answers when on_decision throws", async () => {
    const small = new StubProvider();
    const router = new SmartProvider({
      tiers: [tier("small", small, "s")],
      on_decision: () => {
        throw new Error("telemetry down");
      },
    });

    await expect(router.chat(PROMPT)).resolves.toEqual(REPLY);
    expect(small.calls).toBe(1);
  });

  it("still falls back when on_fallback throws", async () => {
    const small = new StubProvider(new ProviderError("overloaded", { provider: "a", status: 529 }));
    const fallback = new StubProvider();
    const router = new SmartProvider({
      tiers: [tier("small", small, "s"), tier("fallback", fallback, "f")],
      on_fallback: () => {
        throw new Error("telemetry down");
      },
    });

    await expect(router.chat(PROMPT)).resolves.toEqual(REPLY);
    expect(fallback.calls).toBe(1);
  });
});

describe("SmartProvider cancellation", () => {
  it("does not spend a fallback call once the caller has aborted", async () => {
    const abort = new AbortController();
    abort.abort();
    const small = new StubProvider(new Error("aborted"));
    const fallback = new StubProvider();
    const router = new SmartProvider({
      tiers: [tier("small", small, "s"), tier("fallback", fallback, "f")],
    });

    await expect(router.chat({ ...PROMPT, signal: abort.signal })).rejects.toThrow("aborted");
    expect(fallback.calls).toBe(0);
  });
});

describe("SmartProvider cost estimate", () => {
  it("stays finite for a model id that matches an Object.prototype key", async () => {
    const router = new SmartProvider({ tiers: [tier("small", new StubProvider(), "constructor")] });

    const decision = await router.previewDecision(PROMPT);

    expect(Number.isFinite(decision.estimated_cost_usd)).toBe(true);
  });
});

describe("SmartProvider config validation", () => {
  const ok = tier("small", new StubProvider(), "s");

  it("rejects a tier name outside the known set", () => {
    const bad = { ...ok, tier: "huge" as Tier };
    expect(() => new SmartProvider({ tiers: [bad] })).toThrow(/tier/i);
  });

  it("rejects negative pricing", () => {
    const bad = { ...ok, pricing: { input_per_m: -1, output_per_m: 1 } };
    expect(() => new SmartProvider({ tiers: [bad] })).toThrow(/pricing/i);
  });

  it("rejects a negative or non-finite run budget", () => {
    expect(() => new SmartProvider({ tiers: [ok], max_cost_per_run_usd: -1 })).toThrow(/max_cost_per_run_usd/);
    expect(() => new SmartProvider({ tiers: [ok], max_cost_per_run_usd: Number.NaN })).toThrow(
      /max_cost_per_run_usd/,
    );
  });

  it("rejects an empty model id", () => {
    expect(() => new SmartProvider({ tiers: [{ ...ok, model: "" }] })).toThrow(/model/i);
  });

  it("accepts a valid config", () => {
    const valid = { ...ok, pricing: { input_per_m: 0, output_per_m: 1 }, max_context: 1000 };
    expect(() => new SmartProvider({ tiers: [valid], max_cost_per_run_usd: 0 })).not.toThrow();
  });
});
