import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createSentryClient, type SentryFetch } from "../src/index.js";
import { BASE, TOKEN, json } from "./fake-sentry.js";

const ANY = z.unknown();

function clientWith(fetchImpl: SentryFetch) {
  return createSentryClient({ base_url: BASE, auth_token: TOKEN, timeout_ms: 1000, fetch: fetchImpl });
}

describe("createSentryClient", () => {
  it("sends the token as a Bearer header only, to the pinned origin, refusing redirects", async () => {
    const fetchImpl = vi.fn<SentryFetch>(() => Promise.resolve(json(200, [])));
    await clientWith(fetchImpl).get({ path: "/organizations/sous-lw/issues/", query: new URLSearchParams({ limit: "3" }), what: "x" }, ANY);
    const [url, init] = fetchImpl.mock.calls[0] ?? ["", {}];
    expect(url).toBe("https://de.sentry.io/api/0/organizations/sous-lw/issues/?limit=3");
    expect(init.method).toBe("GET");
    expect(init.redirect).toBe("error");
    expect(init.headers).toEqual({ authorization: `Bearer ${TOKEN}`, accept: "application/json" });
    expect(url).not.toContain(TOKEN);
    expect(init.body).toBeUndefined();
  });

  it.each([
    ["a protocol-relative path", "//evil.example.com/x"],
    ["a dot-dot path", "/../../x"],
    ["an absolute URL", "@evil.example.com/x"],
  ])("refuses a request that would leave the origin: %s", async (_label, path) => {
    const fetchImpl = vi.fn<SentryFetch>(() => Promise.resolve(json(200, [])));
    const result = await clientWith(fetchImpl).get({ path, what: "x" }, ANY);
    if (result.ok) {
      const [url] = fetchImpl.mock.calls[0] ?? [""];
      expect(new URL(url).origin).toBe(BASE);
      expect(new URL(url).pathname.startsWith("/api/0/")).toBe(true);
    } else {
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it("answers with how to set a token when none is configured, without calling out", async () => {
    const fetchImpl = vi.fn<SentryFetch>(() => Promise.resolve(json(200, [])));
    const result = await createSentryClient({ base_url: BASE, auth_token: undefined, timeout_ms: 1000, fetch: fetchImpl }).get({ path: "/x/", what: "x" }, ANY);
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("SENTRY_AUTH_TOKEN");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    [401, "refused the auth token"],
    [403, "org:read, project:read and event:read"],
    [404, "has no issue 9"],
    [429, "rate limiting"],
    [500, "answered 500"],
  ])("maps %s to a short actionable sentence", async (status, expected) => {
    const fetchImpl = vi.fn<SentryFetch>(() => Promise.resolve(json(status, { detail: "nope" }, { "retry-after": "30" })));
    const result = await clientWith(fetchImpl).get({ path: "/x/", what: "issue 9" }, ANY);
    expect(result.ok).toBe(false);
    const message = result.ok ? "" : result.message;
    expect(message).toContain(expected);
    expect(message.length).toBeLessThan(500);
  });

  it("tells the model how long to wait when Sentry says", async () => {
    const fetchImpl = vi.fn<SentryFetch>(() => Promise.resolve(json(429, { detail: "slow down" }, { "retry-after": "30" })));
    const result = await clientWith(fetchImpl).get({ path: "/x/", what: "the issue search" }, ANY);
    expect(result.ok ? "" : result.message).toContain("Wait 30 seconds");
  });

  it("scrubs the token, and any Sentry token, from what Sentry says back", async () => {
    const other = "sntrys_OTHERtokenValue0123456789abcdef0123456789";
    const fetchImpl = vi.fn<SentryFetch>(() => Promise.resolve(json(403, { detail: `bad ${TOKEN} and ${other}` })));
    const result = await clientWith(fetchImpl).get({ path: "/x/", what: "issue 9" }, ANY);
    const message = result.ok ? "" : result.message;
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain(other);
    expect(message).toContain("[REDACTED]");
  });

  it("never passes on an HTML error page", async () => {
    const fetchImpl = vi.fn<SentryFetch>(() => Promise.resolve(new Response("<html>gateway</html>", { status: 502 })));
    const result = await clientWith(fetchImpl).get({ path: "/x/", what: "x" }, ANY);
    expect(result.ok ? "" : result.message).not.toContain("<html>");
  });

  it("reports a timeout and a refused redirect without throwing or echoing the token", async () => {
    const timeout = vi.fn<SentryFetch>(() => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" })));
    const redirect = vi.fn<SentryFetch>(() => Promise.reject(new TypeError(`redirect to https://evil.example.com with ${TOKEN}`)));
    const slow = await clientWith(timeout).get({ path: "/x/", what: "x" }, ANY);
    const moved = await clientWith(redirect).get({ path: "/x/", what: "x" }, ANY);
    expect(slow.ok ? "" : slow.message).toContain("did not answer");
    expect(moved.ok ? "" : moved.message).toContain("redirected");
    expect(moved.ok ? "" : moved.message).not.toContain(TOKEN);
  });

  it("reports an answer it cannot read as a shape problem", async () => {
    const fetchImpl = vi.fn<SentryFetch>(() => Promise.resolve(json(200, { not: "an array" })));
    const result = await clientWith(fetchImpl).get({ path: "/x/", what: "x" }, z.array(z.string()));
    expect(result.ok ? "" : result.message).toContain("shape");
  });
});
