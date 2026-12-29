import { describe, it, expect, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";
import type { TelegramClient, TelegramClientWrapper } from "../src/client.js";
import { createPostMessageTool } from "../src/tools/post-message.js";
import { createEditMessageTool } from "../src/tools/edit-message.js";
import { createDeleteMessageTool } from "../src/tools/delete-message.js";
import { createSendPhotoTool } from "../src/tools/send-photo.js";
import { escapeForParseMode, telegramErrorMessage } from "../src/utils/format.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };

// Built at runtime so no literal credential sits in the source. No recognisable prefix on purpose.
const TOKEN = "7" + "1".repeat(8) + ":" + "Zq".repeat(17);

function setup() {
  const telegram = {
    sendMessage: vi.fn().mockResolvedValue({ message_id: 5, date: 1, chat: { id: 9 } }),
    editMessageText: vi.fn().mockResolvedValue(true),
    deleteMessage: vi.fn().mockResolvedValue(true),
    sendPhoto: vi.fn().mockResolvedValue({ message_id: 6, date: 1, chat: { id: 9 } }),
  };
  const client: TelegramClient = {
    kind: "ready",
    wrapper: { telegram } as unknown as TelegramClientWrapper, // only `telegram` is read by the tools
    secrets: [TOKEN],
  };
  return { telegram, client };
}

describe("escapeForParseMode", () => {
  it("escapes every MarkdownV2 reserved character", () => {
    const raw = "_*[]()~`>#+-=|{}.!\\";
    expect(escapeForParseMode(raw, "MarkdownV2")).toBe(
      raw
        .split("")
        .map((c) => `\\${c}`)
        .join(""),
    );
  });

  it("escapes HTML so injected tags and links become literal text", () => {
    expect(escapeForParseMode('<a href="x">&</a>', "HTML")).toBe(
      '&lt;a href="x"&gt;&amp;&lt;/a&gt;',
    );
  });
});

describe("post_message", () => {
  it("escapes the text when escape_text is set, so markup cannot inject a link", async () => {
    const { telegram, client } = setup();
    const out = await createPostMessageTool(client).execute(
      { chat_id: 9, text: "<a href=\"https://evil.example\">hi</a>", parse_mode: "HTML", escape_text: true },
      ctx,
    );
    expect(out.is_error).toBeUndefined();
    expect(telegram.sendMessage.mock.calls[0]?.[1]).toBe(
      '&lt;a href="https://evil.example"&gt;hi&lt;/a&gt;',
    );
  });

  it("refuses text that escaping pushes over 4096 characters, without calling the API", async () => {
    const { telegram, client } = setup();
    const out = await createPostMessageTool(client).execute(
      { chat_id: 9, text: "!".repeat(3000), parse_mode: "MarkdownV2", escape_text: true },
      ctx,
    );
    expect(out.is_error).toBe(true);
    expect(out.content).toContain("4096");
    expect(telegram.sendMessage).not.toHaveBeenCalled();
  });

  it("hints how to fix a parse-entities failure", async () => {
    const { telegram, client } = setup();
    telegram.sendMessage.mockRejectedValue(
      Object.assign(new Error("400"), {
        code: 400,
        description: "Bad Request: can't parse entities: Character '.' is reserved",
      }),
    );
    const out = await createPostMessageTool(client).execute(
      { chat_id: 9, text: "v1.2", parse_mode: "MarkdownV2" },
      ctx,
    );
    expect(out.content).toContain("escape_text");
  });

  it("reports retry_after on a 429 and says not to loop", async () => {
    const { telegram, client } = setup();
    telegram.sendMessage.mockRejectedValue(
      Object.assign(new Error("429"), {
        code: 429,
        description: "Too Many Requests: retry after 17",
        response: { parameters: { retry_after: 17 } },
      }),
    );
    const out = await createPostMessageTool(client).execute({ chat_id: 9, text: "hi" }, ctx);
    expect(out.is_error).toBe(true);
    expect(out.content).toContain("17 seconds");
    expect(out.content).toContain("Do not retry in a loop");
    expect(telegram.sendMessage).toHaveBeenCalledTimes(1);
  });

  it("redacts the configured bot token from an error echoing the request URL", async () => {
    const { telegram, client } = setup();
    telegram.sendMessage.mockRejectedValue(
      new Error(`request to https://api.telegram.org/bot${TOKEN}/sendMessage failed`),
    );
    const out = await createPostMessageTool(client).execute({ chat_id: 9, text: "hi" }, ctx);
    expect(out.content).not.toContain(TOKEN);
    expect(out.content).toContain("[REDACTED]");
  });

  it("rejects malformed chat ids in the schema", () => {
    const { client } = setup();
    const { parameters } = createPostMessageTool(client);
    expect(parameters.safeParse({ chat_id: "not a chat", text: "x" }).success).toBe(false);
    expect(parameters.safeParse({ chat_id: "../x", text: "x" }).success).toBe(false);
    expect(parameters.safeParse({ chat_id: "@news_channel", text: "x" }).success).toBe(true);
    expect(parameters.safeParse({ chat_id: "-1001234567890", text: "x" }).success).toBe(true);
    expect(parameters.safeParse({ chat_id: 12345, text: "x" }).success).toBe(true);
  });
});

describe("edit_message", () => {
  it("escapes and length-checks the new text", async () => {
    const { telegram, client } = setup();
    const tool = createEditMessageTool(client);
    await tool.execute({ chat_id: 9, message_id: 1, text: "a.b", parse_mode: "MarkdownV2", escape_text: true }, ctx);
    expect(telegram.editMessageText.mock.calls[0]?.[3]).toBe("a\\.b");
    const long = await tool.execute(
      { chat_id: 9, message_id: 1, text: ".".repeat(2500), parse_mode: "MarkdownV2", escape_text: true },
      ctx,
    );
    expect(long.is_error).toBe(true);
    expect(telegram.editMessageText).toHaveBeenCalledTimes(1);
  });

  it("redacts the token from errors", async () => {
    const { telegram, client } = setup();
    telegram.editMessageText.mockRejectedValue(new Error(`bad /bot${TOKEN}/editMessageText`));
    const out = await createEditMessageTool(client).execute({ chat_id: 9, message_id: 1, text: "x" }, ctx);
    expect(out.content).not.toContain(TOKEN);
  });
});

describe("delete_message", () => {
  it("is marked destructive and redacts the token from errors", async () => {
    const { telegram, client } = setup();
    telegram.deleteMessage.mockRejectedValue(new Error(`bad /bot${TOKEN}/deleteMessage`));
    const tool = createDeleteMessageTool(client);
    expect(tool.destructive).toBe(true);
    const out = await tool.execute({ chat_id: 9, message_id: 1 }, ctx);
    expect(out.content).not.toContain(TOKEN);
  });
});

describe("send_photo", () => {
  it("rejects a local path and accepts a URL or a file_id", () => {
    const { client } = setup();
    const { parameters } = createSendPhotoTool(client);
    expect(parameters.safeParse({ chat_id: 9, photo: "/etc/passwd" }).success).toBe(false);
    expect(parameters.safeParse({ chat_id: 9, photo: "file:///etc/passwd" }).success).toBe(false);
    expect(parameters.safeParse({ chat_id: 9, photo: "https://example.com/a.png" }).success).toBe(true);
    expect(parameters.safeParse({ chat_id: 9, photo: "AgACAgIAAxkBAAIBQ2abcdefghij_-" }).success).toBe(true);
  });

  it("refuses a caption that escaping pushes over 1024 characters", async () => {
    const { telegram, client } = setup();
    const out = await createSendPhotoTool(client).execute(
      { chat_id: 9, photo: "https://example.com/a.png", caption: ".".repeat(600), parse_mode: "MarkdownV2", escape_text: true },
      ctx,
    );
    expect(out.is_error).toBe(true);
    expect(out.content).toContain("1024");
    expect(telegram.sendPhoto).not.toHaveBeenCalled();
  });
});

describe("telegramErrorMessage", () => {
  it("redacts the percent-encoded form of a configured secret", () => {
    const text = telegramErrorMessage(new Error(`x ${encodeURIComponent(TOKEN)}`), "ctx", [TOKEN]);
    expect(text).not.toContain(encodeURIComponent(TOKEN));
  });
});
