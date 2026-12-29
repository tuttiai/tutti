import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

const compared = vi.hoisted(() => ({ calls: 0 }));

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return {
    ...actual,
    timingSafeEqual: (a: NodeJS.ArrayBufferView, b: NodeJS.ArrayBufferView): boolean => {
      compared.calls += 1;
      return actual.timingSafeEqual(a, b);
    },
  };
});

import { WhatsAppClientWrapper } from "../src/index.js";
import type { FetchLike } from "../src/index.js";

const fetchFn = vi.fn() as unknown as FetchLike;

const config = {
  phoneNumberId: "PNID-H",
  accessToken: "EAA-test",
  verifyToken: "verify-secret",
  appSecret: "app-secret",
  fetchFn,
};

function sign(body: string): string {
  return "sha256=" + createHmac("sha256", "app-secret").update(body).digest("hex");
}

beforeEach(() => {
  compared.calls = 0;
  WhatsAppClientWrapper.cache.clear();
});

afterEach(() => {
  WhatsAppClientWrapper.cache.clear();
});

describe("webhook hardening", () => {
  it("compares the verify token in constant time", async () => {
    const wrapper = new WhatsAppClientWrapper(config);
    const app = await wrapper.whenReady();
    const res = await app.inject({
      method: "GET",
      url: "/webhook",
      query: { "hub.mode": "subscribe", "hub.verify_token": "verify-secreX", "hub.challenge": "c" },
    });
    expect(res.statusCode).toBe(403);
    expect(compared.calls).toBeGreaterThan(0);
  });

  it("still dispatches later messages when one change in a signed payload is malformed", async () => {
    const wrapper = new WhatsAppClientWrapper(config);
    const handler = vi.fn();
    wrapper.subscribeMessage(handler);
    const good = {
      from: "14155552671",
      id: "wamid.OK",
      timestamp: "1700000000",
      type: "text",
      text: { body: "hello" },
    };
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        { id: "1", changes: [{ field: "messages" }, { field: "messages", value: { messages: [good] } }] },
      ],
    });
    const app = await wrapper.whenReady();
    const res = await app.inject({
      method: "POST",
      url: "/webhook",
      headers: { "content-type": "application/json", "x-hub-signature-256": sign(body) },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    await vi.waitFor(() => {
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });
});
