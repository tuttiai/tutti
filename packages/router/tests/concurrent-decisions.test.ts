import type { ChatRequest, ChatResponse, LLMProvider, StreamChunk } from "@tuttiai/types";
import { describe, expect, it } from "vitest";
import { SmartProvider } from "../src/smart-provider.js";
import type { RoutingDecision } from "../src/types.js";

const REPLY: ChatResponse = {
  id: "m",
  content: [{ type: "text", text: "ok" }],
  stop_reason: "end_turn",
  usage: { input_tokens: 1, output_tokens: 1 },
};

/** A provider whose chat() resolves only when the test releases it. */
class GatedProvider implements LLMProvider {
  private release: (() => void) | undefined;
  private readonly gate = new Promise<void>((resolve) => {
    this.release = resolve;
  });

  open(): void {
    this.release?.();
  }

  async chat(_req: ChatRequest): Promise<ChatResponse> {
    await this.gate;
    return REPLY;
  }

  async *stream(_req: ChatRequest): AsyncGenerator<StreamChunk> {
    // Unused.
  }
}

function req(text: string): ChatRequest {
  return { messages: [{ role: "user", content: text }] };
}

describe("SmartProvider concurrent calls", () => {
  it("keeps each call's decision separate while getLastDecision stays the most recent", async () => {
    const gated = new GatedProvider();
    const provider = new SmartProvider({
      tiers: [
        { tier: "small", provider: gated, model: "small-m" },
        { tier: "large", provider: gated, model: "large-m" },
      ],
    });
    const first = req("first");
    const second = req("second");

    const a = provider.chat(first, { force_tier: "small" });
    const b = provider.chat(second, { force_tier: "large" });
    // Let both calls reach the gated provider before either finishes.
    await Promise.resolve();
    await Promise.resolve();
    gated.open();
    await Promise.all([a, b]);

    const own: Array<RoutingDecision | undefined> = [
      provider.getDecisionFor(first),
      provider.getDecisionFor(second),
    ];
    expect(own.map((d) => d?.model)).toEqual(["small-m", "large-m"]);
    // The documented behaviour of the shared getter: the latest call wins.
    expect(provider.getLastDecision()?.model).toBe("large-m");
  });

  it("reports the fallback's decision for a call that fell back", async () => {
    const failing: LLMProvider = {
      chat: () => Promise.reject(new Error("boom")),
      async *stream(): AsyncGenerator<StreamChunk> {
        yield* [];
      },
    };
    const ok = new GatedProvider();
    ok.open();
    const provider = new SmartProvider({
      tiers: [
        { tier: "small", provider: failing, model: "small-m" },
        { tier: "fallback", provider: ok, model: "fallback-m" },
      ],
    });
    const request = req("hello");
    await provider.chat(request);
    expect(provider.getDecisionFor(request)?.model).toBe("fallback-m");
  });

  it("returns undefined for a request no call used", () => {
    const small = new GatedProvider();
    const provider = new SmartProvider({ tiers: [{ tier: "small", provider: small, model: "s" }] });
    expect(provider.getDecisionFor(req("x"))).toBeUndefined();
  });
});
