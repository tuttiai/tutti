import { EventBus } from "@tuttiai/core";
import type { TuttiRuntime } from "@tuttiai/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TuttiInbox } from "../src/inbox.js";
import type {
  InboxAdapter,
  InboxMessage,
  InboxMessageHandler,
  TuttiInboxConfig,
} from "../src/types.js";

const RESULT = {
  session_id: "s1",
  output: "ok",
  messages: [],
  turns: 1,
  usage: { input_tokens: 0, output_tokens: 0 },
};

interface Harness {
  inbox: TuttiInbox;
  run: ReturnType<typeof vi.fn>;
  deliver: (msg: Partial<InboxMessage>) => Promise<void>;
}

async function setup(extra: Partial<TuttiInboxConfig> = {}): Promise<Harness> {
  let handler: InboxMessageHandler | undefined;
  const adapter = {
    platform: "telegram",
    start: vi.fn(async (h: InboxMessageHandler): Promise<void> => {
      handler = h;
    }),
    stop: vi.fn(async (): Promise<void> => {}),
    send: vi.fn(async (): Promise<void> => {}),
  } satisfies InboxAdapter;
  const run = vi.fn().mockResolvedValue(RESULT);
  // Safe cast: the inbox only touches `events` and `run`.
  const runtime = { events: new EventBus(), run } as unknown as TuttiRuntime;
  const inbox = new TuttiInbox(runtime, {
    agent: "a",
    adapters: [adapter],
    rateLimit: { disabled: true },
    ...extra,
  });
  await inbox.start();
  const deliver = async (msg: Partial<InboxMessage>): Promise<void> => {
    await handler?.({
      platform: "telegram",
      platform_user_id: "u1",
      platform_chat_id: "c1",
      text: "hello",
      timestamp: 0,
      raw: {},
      ...msg,
    });
  };
  return { inbox, run, deliver };
}

describe("TuttiInbox webhook redelivery dedupe", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("processes a redelivered message only once", async () => {
    const { inbox, run, deliver } = await setup();
    await deliver({ platform_message_id: "m1" });
    await deliver({ platform_message_id: "m1" });
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    await inbox.stop();
  });

  it("processes distinct message ids and the same id in another chat", async () => {
    const { inbox, run, deliver } = await setup();
    await deliver({ platform_message_id: "m1" });
    await deliver({ platform_message_id: "m2" });
    await deliver({ platform_message_id: "m1", platform_chat_id: "c2" });
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(3);
    await inbox.stop();
  });

  it("falls back to processing every message when no id is exposed", async () => {
    const { inbox, run, deliver } = await setup();
    await deliver({});
    await deliver({});
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    await inbox.stop();
  });

  it("accepts the same id again once the TTL has passed", async () => {
    const { inbox, run, deliver } = await setup({ dedupe: { ttlMs: 1000 } });
    await deliver({ platform_message_id: "m1" });
    await vi.advanceTimersByTimeAsync(1001);
    await deliver({ platform_message_id: "m1" });
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    await inbox.stop();
  });

  it("does not dedupe when disabled", async () => {
    const { inbox, run, deliver } = await setup({ dedupe: { disabled: true } });
    await deliver({ platform_message_id: "m1" });
    await deliver({ platform_message_id: "m1" });
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    await inbox.stop();
  });

  it("lets a redelivery through when the first copy was dropped as queue_full", async () => {
    const { inbox, run, deliver } = await setup({ maxQueuePerChat: 1 });
    let finish: (() => void) | undefined;
    run.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(RESULT);
        }),
    );
    await deliver({ platform_message_id: "m1" });
    await deliver({ platform_message_id: "m2" }); // queue full: dropped, not remembered
    finish?.();
    await vi.advanceTimersByTimeAsync(0);
    await deliver({ platform_message_id: "m2" }); // the platform's retry
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    await inbox.stop();
  });
});
