import { afterEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@tuttiai/types";
import { WhatsAppApiError, type FetchLike } from "../src/graph-client.js";
import { createWhatsAppClient, type WhatsAppClient } from "../src/client.js";
import { createSendTextMessageTool } from "../src/tools/send-text-message.js";
import { createSendTemplateMessageTool } from "../src/tools/send-template-message.js";
import { whatsappErrorMessage } from "../src/utils/format.js";

const ctx: ToolContext = { session_id: "test", agent_name: "test" };

// Built at runtime, with no recognisable prefix, so no literal credential sits in the source.
const ACCESS = "EAAB" + "q".repeat(40);
const VERIFY = "verify-" + "v".repeat(20);
const SECRET = "s".repeat(32);

const clients: WhatsAppClient[] = [];

function setup(fetchFn: FetchLike) {
  const client = createWhatsAppClient({
    phoneNumberId: "pn-" + clients.length,
    accessToken: ACCESS,
    verifyToken: VERIFY,
    appSecret: SECRET,
    port: 0,
    fetchFn,
  });
  clients.push(client);
  return client;
}

function failing(status: number, body: unknown): FetchLike {
  return vi.fn(async () => ({
    ok: false,
    status,
    statusText: "ERR",
    json: async () => body,
    text: async () => JSON.stringify(body),
  }));
}

afterEach(async () => {
  for (const c of clients.splice(0)) if (c.kind === "ready") await c.wrapper.destroy();
});

describe("send_text_message", () => {
  it("rejects a blank body and an over-long recipient before calling the API", async () => {
    const fetchFn = failing(500, {});
    const tool = createSendTextMessageTool(setup(fetchFn));
    const blank = await tool.execute({ to: "14155552671", text: "   " }, ctx);
    expect(blank.is_error).toBe(true);
    expect(blank.content).toContain("blank");
    const long = await tool.execute({ to: "1415555267112345", text: "hi" }, ctx);
    expect(long.is_error).toBe(true);
    const tooLong = await tool.execute({ to: "14155552671", text: "x".repeat(4097) }, ctx);
    expect(tooLong.is_error).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("rejects a leading zero or plus in the recipient", () => {
    const { parameters } = createSendTextMessageTool(setup(failing(500, {})));
    expect(parameters.safeParse({ to: "0612345678", text: "x" }).success).toBe(false);
    expect(parameters.safeParse({ to: "+14155552671", text: "x" }).success).toBe(false);
    expect(parameters.safeParse({ to: "14155552671", text: "x" }).success).toBe(true);
  });

  it("tells the caller how to back off on a Cloud API throttle code, and does not retry", async () => {
    const fetchFn = failing(400, { error: { message: "Too many messages", code: 130429 } });
    const out = await createSendTextMessageTool(setup(fetchFn)).execute(
      { to: "14155552671", text: "hi" },
      ctx,
    );
    expect(out.is_error).toBe(true);
    expect(out.content).toContain("rate limiting");
    expect(out.content).toContain("Do not retry in a loop");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("handles a bare HTTP 429", async () => {
    const fetchFn: FetchLike = async () => ({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      json: async () => {
        throw new Error("not json");
      },
      text: async () => "slow down",
    });
    const out = await createSendTextMessageTool(setup(fetchFn)).execute(
      { to: "14155552671", text: "hi" },
      ctx,
    );
    expect(out.content).toContain("rate limit");
    expect(out.content).toContain("60 seconds");
  });

  it("flags an expired token with a fix hint", async () => {
    const out = await createSendTextMessageTool(
      setup(failing(401, { error: { message: "Error validating access token", code: 190 } })),
    ).execute({ to: "14155552671", text: "hi" }, ctx);
    expect(out.content).toContain("WHATSAPP_ACCESS_TOKEN");
  });

  it("redacts the configured access token, verify token and app secret from errors", async () => {
    const fetchFn = failing(500, {
      error: { message: `bad ${ACCESS} ${VERIFY} ${SECRET} ${encodeURIComponent(ACCESS)}`, code: 1 },
    });
    const out = await createSendTextMessageTool(setup(fetchFn)).execute(
      { to: "14155552671", text: "hi" },
      ctx,
    );
    for (const s of [ACCESS, VERIFY, SECRET]) expect(out.content).not.toContain(s);
    expect(out.content).toContain("[REDACTED]");
  });
});

describe("send_template_message", () => {
  const base = { to: "14155552671", template_name: "order_update", language_code: "en_US" };

  it("validates the template name, language code and component bounds", () => {
    const { parameters } = createSendTemplateMessageTool(setup(failing(500, {})));
    expect(parameters.safeParse(base).success).toBe(true);
    expect(parameters.safeParse({ ...base, template_name: "../x" }).success).toBe(false);
    expect(parameters.safeParse({ ...base, template_name: "Has Space" }).success).toBe(false);
    expect(parameters.safeParse({ ...base, language_code: "english please" }).success).toBe(false);
    expect(parameters.safeParse({ ...base, components: ["str"] }).success).toBe(false);
    const many = Array.from({ length: 11 }, () => ({ type: "body" }));
    expect(parameters.safeParse({ ...base, components: many }).success).toBe(false);
    const huge = [{ type: "body", parameters: [{ type: "text", text: "x".repeat(20000) }] }];
    expect(parameters.safeParse({ ...base, components: huge }).success).toBe(false);
  });

  it("refuses invalid input at execute time without calling the API", async () => {
    const fetchFn = failing(500, {});
    const out = await createSendTemplateMessageTool(setup(fetchFn)).execute(
      { ...base, template_name: "Bad Name" },
      ctx,
    );
    expect(out.is_error).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("redacts configured secrets from template errors", async () => {
    const out = await createSendTemplateMessageTool(
      setup(failing(500, { error: { message: `bad ${ACCESS}`, code: 1 } })),
    ).execute(base, ctx);
    expect(out.content).not.toContain(ACCESS);
  });
});

describe("WhatsAppApiError and whatsappErrorMessage", () => {
  it("classifies throttle codes", () => {
    expect(new WhatsAppApiError({ message: "m", code: 80007 }).isRateLimited).toBe(true);
    expect(new WhatsAppApiError({ message: "m", code: 131047 }).isRateLimited).toBe(false);
  });

  it("redacts exact secrets passed explicitly", () => {
    expect(whatsappErrorMessage(new Error(`x ${ACCESS}`), "ctx", [ACCESS])).not.toContain(ACCESS);
  });
});
