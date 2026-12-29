/**
 * The runner retries a provider failure only when a retry can help, and a
 * long Retry-After is bounded rather than slept in full.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import { AgentRunner } from "../src/agent-runner.js";
import { EventBus } from "../src/event-bus.js";
import { AuthenticationError, ContextWindowError, ProviderError, RateLimitError } from "../src/errors.js";
import { InMemorySessionStore } from "../src/session-store.js";
import { createMockProvider, simpleAgent, textResponse } from "./helpers/mock-provider.js";

function runnerFor(provider: ReturnType<typeof createMockProvider>): AgentRunner {
  return new AgentRunner(provider, new EventBus(), new InMemorySessionStore());
}

afterEach(() => {
  vi.useRealTimers();
});

describe("AgentRunner provider retries", () => {
  it.each([
    ["401 authentication", new AuthenticationError("test")],
    ["400 bad request", new ProviderError("bad request", { provider: "test", status: 400 })],
    ["context overflow", new ContextWindowError("test")],
  ])("does not retry a %s", async (_name, error) => {
    const provider = createMockProvider([]);
    provider.chat.mockRejectedValue(error);

    await expect(runnerFor(provider).run(simpleAgent, "hi")).rejects.toBe(error);

    expect(provider.chat).toHaveBeenCalledOnce();
  });

  it("retries a 529 with backoff and stops after three attempts", async () => {
    vi.useFakeTimers();
    const provider = createMockProvider([]);
    provider.chat.mockRejectedValue(new ProviderError("overloaded", { provider: "test", status: 529 }));

    const run = runnerFor(provider).run(simpleAgent, "hi");
    const outcome = expect(run).rejects.toBeInstanceOf(ProviderError);
    await vi.advanceTimersByTimeAsync(10_000);
    await outcome;

    expect(provider.chat).toHaveBeenCalledTimes(3);
  });

  it("recovers when a 503 clears on the second attempt", async () => {
    vi.useFakeTimers();
    const provider = createMockProvider([]);
    provider.chat
      .mockRejectedValueOnce(new ProviderError("unavailable", { provider: "test", status: 503 }))
      .mockResolvedValueOnce(textResponse("back"));

    const run = runnerFor(provider).run(simpleAgent, "hi");
    await vi.advanceTimersByTimeAsync(2_000);

    await expect(run).resolves.toMatchObject({ output: "back" });
    expect(provider.chat).toHaveBeenCalledTimes(2);
  });

  it("waits no longer than a minute on an hour-long Retry-After", async () => {
    vi.useFakeTimers();
    const provider = createMockProvider([]);
    provider.chat
      .mockRejectedValueOnce(new RateLimitError("test", 3600))
      .mockResolvedValueOnce(textResponse("after the wait"));

    const run = runnerFor(provider).run(simpleAgent, "hi");
    await vi.advanceTimersByTimeAsync(61_000);

    await expect(run).resolves.toMatchObject({ output: "after the wait" });
  });
});
