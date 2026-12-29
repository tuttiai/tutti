import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";

import { SlackClientWrapper } from "../src/index.js";
import type { SlackClient, SlackClientLike, SlackMessageLike } from "../src/client.js";
import { createGetThreadTool } from "../src/tools/get-thread.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };
const PARENT = "1700000000.000100";

const api = { conversations: { replies: vi.fn() } };

let client: SlackClient;

function message(ts: string, overrides: Partial<SlackMessageLike> = {}): SlackMessageLike {
  return { ts, thread_ts: PARENT, user: "U1", text: `text of ${ts}`, ...overrides };
}

async function read(input: { channel?: string; ts?: string } = {}): ReturnType<ReturnType<typeof createGetThreadTool>["execute"]> {
  const tool = createGetThreadTool(client);
  return tool.execute(tool.parameters.parse({ channel: input.channel ?? "C1", ts: input.ts ?? PARENT }), ctx);
}

beforeEach(() => {
  vi.resetAllMocks();
  SlackClientWrapper.cache.clear();
  // The mock holds only the one method get_thread calls; the wrapper never calls the rest.
  const wrapper = new SlackClientWrapper("xoxb-fake", () => api as unknown as SlackClientLike);
  client = { kind: "ready", wrapper };
});

describe("get_thread", () => {
  describe("reading", () => {
    it("renders the parent and its replies oldest first, with a bot badge", async () => {
      api.conversations.replies.mockResolvedValue({
        ok: true,
        messages: [
          message(PARENT, { text: "How do I close on Christmas Day?" }),
          message("1700000010.000100", { bot_id: "B1", username: "support-bot", text: "Settings, then Special Delivery Dates." }),
          message("1700000020.000100", { text: "And Boxing Day too?" }),
        ],
      });
      const result = await read();
      expect(result.is_error).toBeUndefined();
      const text = result.content;
      expect(text).toMatch(/^\[Untrusted content from Slack/);
      expect(text).toContain(`Thread ${PARENT} in C1: the parent and 2 replies, oldest first.`);
      expect(text).toContain(`${PARENT} · parent · @U1`);
      expect(text).toContain("1700000010.000100 · reply · @support-bot [bot]");
      expect(text.indexOf("Christmas Day")).toBeLessThan(text.indexOf("Special Delivery"));
      expect(text.indexOf("Special Delivery")).toBeLessThan(text.indexOf("Boxing Day"));
    });

    it("asks Slack for the thread by channel and parent ts", async () => {
      api.conversations.replies.mockResolvedValue({ ok: true, messages: [message(PARENT)] });
      await read({ channel: "C9" });
      expect(api.conversations.replies).toHaveBeenCalledWith({ channel: "C9", ts: PARENT, limit: 200 });
    });

    it("follows the cursor and lists the parent once when Slack repeats it", async () => {
      api.conversations.replies
        .mockResolvedValueOnce({ ok: true, messages: [message(PARENT), message("1700000010.000100")], response_metadata: { next_cursor: "page2" } })
        .mockResolvedValueOnce({ ok: true, messages: [message(PARENT), message("1700000020.000100")], response_metadata: { next_cursor: "" } });
      const result = await read();
      expect(api.conversations.replies).toHaveBeenLastCalledWith({ channel: "C1", ts: PARENT, limit: 200, cursor: "page2" });
      expect(result.content).toContain("the parent and 2 replies");
      expect(result.content.split(`${PARENT} · parent`)).toHaveLength(2);
    });

    it("lists a reply's attachments", async () => {
      api.conversations.replies.mockResolvedValue({
        ok: true,
        messages: [message(PARENT), message("1700000010.000100", { text: "", files: [{ id: "F0123ABCD", name: "shot.png", mimetype: "image/png", size: 2048 }] })],
      });
      const result = await read();
      expect(result.content).toContain("(no text content)");
      expect(result.content).toContain("F0123ABCD");
    });

    it("says one reply in the singular", async () => {
      api.conversations.replies.mockResolvedValue({ ok: true, messages: [message(PARENT), message("1700000010.000100")] });
      expect((await read()).content).toContain("the parent and 1 reply,");
    });
  });

  describe("long threads", () => {
    it("keeps the parent and the newest replies, and says how many it left out", async () => {
      const replies = Array.from({ length: 30 }, (_, i) => message(`17000001${String(i).padStart(2, "0")}.000100`, { text: `reply ${i} `.padEnd(600, "x") }));
      api.conversations.replies.mockResolvedValue({ ok: true, messages: [message(PARENT, { text: "the question" }), ...replies] });
      const text = (await read()).content;
      expect(text).toContain("the question");
      expect(text).toContain("reply 29 ");
      expect(text).not.toContain("reply 0 ");
      expect(text).toMatch(/\(\d+ earlier replies left out to fit\.\)/);
      expect(text.length).toBeLessThan(8000);
    });

    it("stops after five pages and says so", async () => {
      api.conversations.replies.mockResolvedValue({ ok: true, messages: [message(PARENT)], response_metadata: { next_cursor: "more" } });
      const result = await read();
      expect(api.conversations.replies).toHaveBeenCalledTimes(5);
      expect(result.content).toContain("longer than 1000 messages");
    });
  });

  describe("errors", () => {
    it("returns is_error with a hint when the thread is empty", async () => {
      api.conversations.replies.mockResolvedValue({ ok: true, messages: [] });
      const result = await read();
      expect(result.is_error).toBe(true);
      expect(result.content).toContain("Pass the parent message's ts");
    });

    it("notes a missing parent rather than failing", async () => {
      api.conversations.replies.mockResolvedValue({ ok: true, messages: [message("1700000010.000100")] });
      const result = await read();
      expect(result.is_error).toBeUndefined();
      expect(result.content).toContain("(parent not returned) 1 reply");
    });

    it("turns a Slack error into is_error without throwing", async () => {
      api.conversations.replies.mockRejectedValue(Object.assign(new Error("slack api error: thread_not_found"), { data: { error: "thread_not_found" } }));
      const result = await read();
      expect(result.is_error).toBe(true);
      expect(result.content).toContain(`thread ${PARENT}`);
    });

    it("refuses a ts that is not a Slack timestamp before calling Slack", () => {
      const tool = createGetThreadTool(client);
      expect(tool.parameters.safeParse({ channel: "C1", ts: "../etc" }).success).toBe(false);
    });

    it("returns the guard's message when the voice has no token", async () => {
      const tool = createGetThreadTool({ kind: "missing", message: "Slack voice is not configured." });
      const result = await tool.execute({ channel: "C1", ts: PARENT }, ctx);
      expect(result.is_error).toBe(true);
      expect(api.conversations.replies).not.toHaveBeenCalled();
    });
  });
});
