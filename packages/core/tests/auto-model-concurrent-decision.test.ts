/**
 * The runner reads the model a router chose for ITS call, not the router's
 * most recent decision, which a concurrent run may have overwritten.
 */

import { describe, it, expect } from "vitest";
import type { ChatRequest, ChatResponse, LLMProvider, StreamChunk } from "@tuttiai/types";
import type { TuttiSpan } from "@tuttiai/telemetry";
import { AgentRunner } from "../src/agent-runner.js";
import { EventBus } from "../src/event-bus.js";
import { InMemorySessionStore } from "../src/session-store.js";
import { getTuttiTracer } from "../src/telemetry.js";
import { simpleAgent } from "./helpers/mock-provider.js";

/** A router whose "last" decision is always another call's, as under concurrency. */
class OverwrittenRouter implements LLMProvider {
  readonly name = "smart-router";
  config = {};
  private readonly own = new WeakMap<ChatRequest, { model: string }>();

  async previewDecision(): Promise<{ estimated_cost_usd: number }> {
    return { estimated_cost_usd: 0 };
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    this.own.set(req, { model: "own-model" });
    return {
      id: "r",
      content: [{ type: "text", text: "ok" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    };
  }

  async *stream(): AsyncGenerator<StreamChunk> {
    // Unused.
  }

  getLastDecision(): { model: string } {
    return { model: "someone-elses-model" };
  }

  getDecisionFor(req: ChatRequest): { model: string } | undefined {
    return this.own.get(req);
  }
}

describe("model: 'auto' with a concurrent router", () => {
  it("attributes the span to the call's own decision, not the last one", async () => {
    const closed: TuttiSpan[] = [];
    const unsubscribe = getTuttiTracer().subscribe((s) => {
      if (s.status !== "running") closed.push(s);
    });
    try {
      const runner = new AgentRunner(new OverwrittenRouter(), new EventBus(), new InMemorySessionStore());
      await runner.run({ ...simpleAgent, model: "auto" }, "hi");
    } finally {
      unsubscribe();
    }
    const llmSpan = closed.find((s) => s.name === "llm.completion");
    expect(llmSpan?.attributes.model).toBe("own-model");
  });
});
