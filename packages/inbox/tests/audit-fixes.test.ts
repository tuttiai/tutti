import { EventBus } from "@tuttiai/core";
import type { TuttiRuntime } from "@tuttiai/core";
import { describe, expect, it, vi } from "vitest";
import { TuttiInbox } from "../src/inbox.js";
import type { InboxAdapter, InboxMessageHandler, InboxPlatform } from "../src/types.js";

function makeAdapter(platform: InboxPlatform, startError?: Error) {
  return {
    platform,
    start: vi.fn(async (_h: InboxMessageHandler): Promise<void> => {
      if (startError) throw startError;
    }),
    stop: vi.fn(async (): Promise<void> => {}),
    send: vi.fn(async (): Promise<void> => {}),
  } satisfies InboxAdapter;
}

function makeRuntime(): TuttiRuntime {
  // Safe cast: the inbox only touches `events` and `run`, neither used here.
  return { events: new EventBus(), run: vi.fn() } as unknown as TuttiRuntime;
}

describe("TuttiInbox.start", () => {
  it("stops the adapters it already started when a later adapter fails to start", async () => {
    const good = makeAdapter("telegram");
    const bad = makeAdapter("slack", new Error("SLACK_APP_TOKEN missing"));
    const inbox = new TuttiInbox(makeRuntime(), { agent: "a", adapters: [good, bad] });

    await expect(inbox.start()).rejects.toThrow("SLACK_APP_TOKEN missing");

    expect(good.stop).toHaveBeenCalledTimes(1);
  });

  it("can be started again after a failed start", async () => {
    const good = makeAdapter("telegram");
    const bad = makeAdapter("slack", new Error("boom"));
    const inbox = new TuttiInbox(makeRuntime(), { agent: "a", adapters: [good, bad] });

    await expect(inbox.start()).rejects.toThrow("boom");
    await expect(inbox.start()).rejects.toThrow("boom");

    expect(good.start).toHaveBeenCalledTimes(2);
  });
});

describe("TuttiInbox error stages", () => {
  it("reports a failed first reply as stage 'reply', and a failed agent run as 'dispatch'", async () => {
    const adapter = makeAdapter("telegram");
    adapter.send.mockRejectedValueOnce(new Error("send failed"));
    const runtime = makeRuntime();
    const run = vi.fn()
      .mockResolvedValueOnce({ session_id: "s1", output: "hi", messages: [], turns: 1, usage: { input_tokens: 0, output_tokens: 0 } })
      .mockRejectedValueOnce(new Error("agent failed"));
    Object.assign(runtime, { run });
    const stages: string[] = [];
    runtime.events.on("inbox:error", (e) => stages.push(e.stage));
    let handler: InboxMessageHandler | undefined;
    adapter.start.mockImplementation(async (h) => {
      handler = h;
    });
    const inbox = new TuttiInbox(runtime, { agent: "a", adapters: [adapter] });
    await inbox.start();

    const base = { platform: "telegram" as const, text: "hello", timestamp: 0, raw: {} };
    await handler?.({ ...base, platform_user_id: "u1", platform_chat_id: "c1" });
    await handler?.({ ...base, platform_user_id: "u2", platform_chat_id: "c2" });
    await vi.waitFor(() => expect(stages).toHaveLength(2));

    expect(stages.sort()).toEqual(["dispatch", "reply"]);
    await inbox.stop();
  });
});
