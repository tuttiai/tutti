import { afterEach, describe, expect, it, vi } from "vitest";

import { MetabaseVoice, type MetabaseFetch } from "../src/index.js";
import { BASE, KEY, fakeMetabase, json, run, text, voiceWith } from "./fake-metabase.js";

const DATABASES = { data: [{ id: 2, name: "Storefront", engine: "postgres" }] };

/** A fetch that answers every call with one response. */
function always(response: () => Response): MetabaseFetch {
  return vi.fn<MetabaseFetch>(() => Promise.resolve(response()));
}

/** The error text a voice returns for list_databases over a fetch. */
async function failureOf(fetchImpl: MetabaseFetch): Promise<string> {
  const result = await run(voiceWith(fetchImpl), "list_databases");
  expect(result.is_error).toBe(true);
  return result.content;
}

describe("the Metabase client", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends the key only as x-api-key, refuses redirects and bounds the wait", async () => {
    const { fetch, calls } = fakeMetabase({ "GET /api/database": DATABASES });
    await run(voiceWith(fetch), "list_databases");
    const call = calls.at(0);
    expect(call?.url.toString()).toBe(`${BASE}/api/database`);
    expect(call?.init.headers).toEqual({ "x-api-key": KEY, accept: "application/json" });
    expect(call?.init.redirect).toBe("error");
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it("keeps a path the address has, and drops its trailing slash", async () => {
    const { fetch, calls } = fakeMetabase({ "GET /metabase/api/database": DATABASES });
    const result = await run(voiceWith(fetch, { url: "https://example.com/metabase/" }), "list_databases");
    expect(result.is_error).toBeUndefined();
    expect(calls.at(0)?.url.toString()).toBe("https://example.com/metabase/api/database");
  });

  it("drops every trailing slash, and keeps slashes inside the path", async () => {
    const { fetch, calls } = fakeMetabase({ "GET /a//b/api/database": DATABASES });
    await run(voiceWith(fetch, { url: "https://example.com/a//b///" }), "list_databases");
    expect(calls.at(0)?.url.toString()).toBe("https://example.com/a//b/api/database");
  });

  it("falls back to METABASE_API_KEY", async () => {
    vi.stubEnv("METABASE_API_KEY", "mb_fromTheEnvironment000000000");
    const { fetch, calls } = fakeMetabase({ "GET /api/database": DATABASES });
    await run(new MetabaseVoice({ url: BASE }, { fetch }), "list_databases");
    expect(calls.at(0)?.init.headers).toMatchObject({ "x-api-key": "mb_fromTheEnvironment000000000" });
  });

  it("says how to set a key when there is none, and calls nothing", async () => {
    vi.stubEnv("METABASE_API_KEY", "");
    const { fetch, calls } = fakeMetabase({});
    const result = await run(new MetabaseVoice({ url: BASE }, { fetch }), "list_databases");
    expect(result).toMatchObject({ is_error: true });
    expect(result.content).toContain("METABASE_API_KEY");
    expect(calls).toHaveLength(0);
  });

  describe("turns every refusal into a sentence with a fix", () => {
    it.each([
      [401, "regenerated"],
      [403, "Admin settings > Permissions"],
      [404, "list_databases"],
      [429, "Try again in a minute"],
      [503, "Try again in a minute"],
    ])("%i", async (status, hint) => {
      expect(await failureOf(always(() => text(status, "nope")))).toContain(hint);
    });

    it("passes on Metabase's plain-text 403 sentence", async () => {
      expect(await failureOf(always(() => text(403, "You don't have permissions to do that.")))).toContain("You don't have permissions to do that.");
    });

    it("passes on a JSON message for an unexpected status", async () => {
      const message = await failureOf(always(() => json(500, { message: "Something broke" })));
      expect(message).toContain("500");
      expect(message).toContain("Something broke");
    });

    it("leaves out an HTML error page", async () => {
      const message = await failureOf(always(() => text(502, "<html><body>Bad gateway</body></html>")));
      expect(message).not.toContain("<html>");
    });

    it("scrubs the key, and any other Metabase key, from what Metabase says", async () => {
      const message = await failureOf(always(() => json(400, { message: `bad key ${KEY} and mb_someOtherKey0123456789abcdef` })));
      expect(message).not.toContain(KEY);
      expect(message).not.toContain("mb_someOtherKey");
      expect(message).toContain("[REDACTED]");
    });
  });

  it("says a slow request was stopped", async () => {
    const timedOut = vi.fn<MetabaseFetch>(() => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")));
    expect(await failureOf(timedOut)).toContain("did not answer the database list within 30000 ms");
  });

  it("says a failed connection or a redirect could not reach Metabase", async () => {
    const refused = vi.fn<MetabaseFetch>(() => Promise.reject(new TypeError("fetch failed")));
    expect(await failureOf(refused)).toContain("Could not reach Metabase");
  });

  it("says when an answer is in a shape it does not read", async () => {
    expect(await failureOf(always(() => json(200, { unexpected: true })))).toContain("shape");
  });
});
