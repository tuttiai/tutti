import { describe, expect, it } from "vitest";

import { createTokenSource, MISSING_KEY_MESSAGE } from "../src/token.js";
import { createRedactor } from "../src/utils/redactor.js";
import { fakeGoogle, json, keyText, TOKEN, TOKEN_URL } from "./fake-gcloud.js";

function source(fetchImpl: ReturnType<typeof fakeGoogle>["fetch"], clock: { now: number }, key: string | undefined = keyText()) {
  return createTokenSource({ key_text: key, fetch: fetchImpl, timeout_ms: 1000, now: () => clock.now, redactor: createRedactor() });
}

describe("createTokenSource", () => {
  it("posts a form with the jwt-bearer grant to the token URI, with no redirects", async () => {
    const fake = fakeGoogle();
    const got = await source(fake.fetch, { now: 0 }).get();
    expect(got).toEqual({ ok: true, data: TOKEN });
    const call = fake.calls[0];
    expect(call?.url).toBe(TOKEN_URL);
    expect(call?.method).toBe("POST");
    expect(call?.body["grant_type"]).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    expect(typeof call?.body["assertion"]).toBe("string");
    expect(call?.init.redirect).toBe("error");
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it("caches the token until five minutes before expiry, then renews it", async () => {
    const fake = fakeGoogle();
    const clock = { now: 1_000_000 };
    const tokens = source(fake.fetch, clock);
    await tokens.get();
    clock.now += 3_300_000 - 1;
    await tokens.get();
    expect(fake.calls).toHaveLength(1);
    clock.now += 1;
    await tokens.get();
    expect(fake.calls).toHaveLength(2);
  });

  it("shares one exchange between callers that ask together", async () => {
    const fake = fakeGoogle();
    const tokens = source(fake.fetch, { now: 0 });
    await Promise.all([tokens.get(), tokens.get(), tokens.get()]);
    expect(fake.calls).toHaveLength(1);
  });

  it("exchanges again after invalidate", async () => {
    const fake = fakeGoogle();
    const tokens = source(fake.fetch, { now: 0 });
    await tokens.get();
    tokens.invalidate();
    await tokens.get();
    expect(fake.calls).toHaveLength(2);
  });

  it("says how to configure a key when there is none, without calling Google", async () => {
    const fake = fakeGoogle();
    expect(await source(fake.fetch, { now: 0 }, "  ").get()).toEqual({ ok: false, message: MISSING_KEY_MESSAGE });
    expect(fake.calls).toHaveLength(0);
  });

  it("turns a refusal into a sentence with Google's short reason", async () => {
    const fake = fakeGoogle({ [TOKEN_URL]: () => json(400, { error: "invalid_grant", error_description: "Invalid JWT Signature." }) });
    const got = await source(fake.fetch, { now: 0 }).get();
    expect(got.ok).toBe(false);
    if (!got.ok) expect(got.message).toContain("Invalid JWT Signature.");
  });
});
