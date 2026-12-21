import { describe, expect, it } from "vitest";

import { EVENT_FULL, EVENT_LIST, ISSUE_API, ISSUE_PAYMENTS, PROJECTS, RELEASES, TAG_VALUES } from "./fixtures.js";
import { fakeSentry, paths, run, voiceWith } from "./fake-sentry.js";

const ORG = "/api/0/organizations/sous-lw";
const ISSUE = `${ORG}/issues/5120001`;
const routes = {
  [`${ORG}/shortids/ES-API-3F1/`]: { groupId: "5120001" },
  [`${ISSUE}/`]: ISSUE_API,
  [`${ISSUE}/events/`]: EVENT_LIST,
  [`${ISSUE}/events/latest/`]: EVENT_FULL,
  [`${ISSUE}/events/oldest/`]: EVENT_FULL,
  [`${ISSUE}/events/recommended/`]: EVENT_FULL,
  [`${ISSUE}/events/a1b2c3d4e5f60718293a4b5c6d7e8f90/`]: EVENT_FULL,
  [`${ISSUE}/tags/release/values/`]: TAG_VALUES,
  [`${ORG}/shortids/PAYMENTS-1/`]: { groupId: "5120003" },
  [`${ORG}/issues/5120003/`]: ISSUE_PAYMENTS,
  [`${ORG}/projects/`]: PROJECTS,
  [`${ORG}/releases/`]: RELEASES,
};

describe("list_issue_events", () => {
  it("lists id, timestamp, release, transaction or url without its query, and message", async () => {
    const { fetch } = fakeSentry(routes);
    const lines = (await run(voiceWith(fetch), "list_issue_events", { issue: "ES-API-3F1" })).content.split("\n");
    expect(lines[1]).toBe("2 events of ES-API-3F1, newest first");
    expect(lines[2]).toBe("a1b2c3d4e5f60718293a4b5c6d7e8f90 | 2026-12-21 17:55Z | es-api@2026.12.20 | /api/v1/stores/{id}/zones/ | TypeError: Cannot read properties of undefined");
    expect(lines[3]).toBe("0f9e8d7c6b5a40312233445566778899 | 2026-12-21 17:40Z | es-api@2026.12.20 | https://api.example.com/x | TypeError");
  });

  it("sends the limit, asks for the short form, and passes the query", async () => {
    const { fetch, calls } = fakeSentry(routes);
    await run(voiceWith(fetch), "list_issue_events", { issue: "ES-API-3F1", limit: 10, query: "release:es-api@2026.12.20" });
    const call = calls.find((c) => c.url.pathname.endsWith("/events/"));
    expect(call?.url.searchParams.get("per_page")).toBe("10");
    expect(call?.url.searchParams.has("limit")).toBe(false);
    expect(call?.url.searchParams.get("full")).toBe("false");
    expect(call?.url.searchParams.get("query")).toBe("release:es-api@2026.12.20");
  });

  it("refuses a limit above 10", () => {
    const { fetch } = fakeSentry(routes);
    const tool = voiceWith(fetch).tools.find((t) => t.name === "list_issue_events");
    expect(tool?.parameters.safeParse({ issue: "1", limit: 11 }).success).toBe(false);
  });

  it("refuses an issue outside the project list before reading its events", async () => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch, { projects: ["es-api"] }), "list_issue_events", { issue: "PAYMENTS-1" });
    expect(result.is_error).toBe(true);
    expect(paths(calls).some((p) => p.includes("/events/"))).toBe(false);
  });
});

describe("get_event", () => {
  it.each(["latest", "oldest", "recommended", "a1b2c3d4e5f60718293a4b5c6d7e8f90"])("fetches %s", async (event) => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch), "get_event", { issue: "ES-API-3F1", event });
    expect(result.is_error).not.toBe(true);
    expect(paths(calls)).toContain(`${ISSUE}/events/${event}/`);
  });

  it("shows the exception, request without its query, tags capped at 15, and breadcrumbs", async () => {
    const tags = Array.from({ length: 20 }, (_, i) => ({ key: `k${String(i)}`, value: `v${String(i)}` }));
    const { fetch } = fakeSentry({ ...routes, [`${ISSUE}/events/latest/`]: { ...EVENT_FULL, tags } });
    const out = (await run(voiceWith(fetch), "get_event", { issue: "ES-API-3F1", event: "latest" })).content;
    expect(out).toContain("event a1b2c3d4e5f60718293a4b5c6d7e8f90 of ES-API-3F1 at 2026-12-21 17:55Z");
    expect(out).toContain("in-app frames, innermost first (2 of 2)");
    expect(out).toContain("request: GET https://api.example.com/api/v1/stores/9/zones/\n");
    expect(out).not.toContain("abc123");
    expect(out).not.toContain("Bearer secret");
    expect(out).toContain("k14=v14");
    expect(out).not.toContain("k15=");
    expect(out).toContain("last 8 breadcrumbs:");
  });

  it("limits the exception value to 500 characters and the frames to 15", async () => {
    const frames = Array.from({ length: 40 }, (_, i) => ({ filename: `app/f${String(i)}.py`, function: `fn${String(i)}`, lineNo: i + 1, inApp: true }));
    const event = { ...EVENT_FULL, entries: [{ type: "exception", data: { values: [{ type: "ValueError", value: "v".repeat(2000), stacktrace: { frames } }] } }] };
    const { fetch } = fakeSentry({ ...routes, [`${ISSUE}/events/latest/`]: event });
    const out = (await run(voiceWith(fetch, { max_chars: 20_000 }), "get_event", { issue: "ES-API-3F1", event: "latest" })).content;
    expect(out).toContain("(15 of 40)");
    expect(out.match(/^ {2}app\/f\d+\.py/gm)).toHaveLength(15);
    expect(out).toContain("app/f39.py:40 in fn39");
    expect(out).not.toContain("v".repeat(501));
  });

  it.each([["../../x"], ["not-an-event"], ["latest/../../x"], ["A1B2"]])("refuses %s as an event without any request", async (event) => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch), "get_event", { issue: "ES-API-3F1", event });
    expect(result.is_error).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe("tag_values", () => {
  it("lists value, count and last seen, most common first", async () => {
    const { fetch } = fakeSentry(routes);
    const lines = (await run(voiceWith(fetch), "tag_values", { issue: "ES-API-3F1", key: "release" })).content.split("\n");
    expect(lines[1]).toBe("2 values of release on ES-API-3F1, most common first");
    expect(lines[2]).toBe("es-api@2026.12.20 | 1500 | 2026-12-21 17:55Z");
    expect(lines[3]).toBe("es-api@2026.12.14 | 300 | 2026-12-20 10:00Z");
  });

  it("asks Sentry for the most common values first, so the local slice keeps the right set", async () => {
    const { fetch, calls } = fakeSentry(routes);
    await run(voiceWith(fetch), "tag_values", { issue: "ES-API-3F1", key: "release" });
    expect(calls.find((c) => c.url.pathname.endsWith("/values/"))?.url.searchParams.get("sort")).toBe("count");
  });

  it("applies the limit", async () => {
    const { fetch } = fakeSentry(routes);
    const out = (await run(voiceWith(fetch), "tag_values", { issue: "ES-API-3F1", key: "release", limit: 1 })).content;
    expect(out).toContain("1 value of release");
    expect(out).not.toContain("es-api@2026.12.14");
  });

  it.each([["../x"], ["a/b"], ["a b"], [""], [".."], ["."], [".hidden"]])("refuses %j as a tag key without any request", async (key) => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch), "tag_values", { issue: "ES-API-3F1", key }).catch(() => ({ is_error: true }));
    expect(result.is_error).toBe(true);
    expect(calls).toHaveLength(0);
  });
});

describe("list_releases", () => {
  it("lists version, created, last deploy and counts", async () => {
    const { fetch } = fakeSentry(routes);
    const lines = (await run(voiceWith(fetch), "list_releases")).content.split("\n");
    expect(lines[1]).toBe("2 releases, newest first");
    expect(lines[2]).toBe("es-api@2026.12.20 | 2026-12-20 09:10Z | production 2026-12-20 09:30Z | 4 | 12");
    expect(lines[3]).toBe("es-api@2026.12.17 | 2026-12-17 09:10Z | no deploy | 0 | 3");
  });

  it("sends per_page and resolves the project", async () => {
    const { fetch, calls } = fakeSentry(routes);
    await run(voiceWith(fetch), "list_releases", { project: "es-api", limit: 10 });
    const call = calls.find((c) => c.url.pathname.endsWith("/releases/"));
    expect(call?.url.searchParams.get("per_page")).toBe("10");
    expect(call?.url.searchParams.getAll("project")).toEqual(["4501"]);
  });

  it("refuses a project outside the list, and filters to the list when none is named", async () => {
    const { fetch, calls } = fakeSentry(routes);
    const voice = voiceWith(fetch, { projects: ["es-api"] });
    expect((await run(voice, "list_releases", { project: "payments" })).is_error).toBe(true);
    await run(voice, "list_releases");
    expect(calls.find((c) => c.url.pathname.endsWith("/releases/"))?.url.searchParams.getAll("project")).toEqual(["4501"]);
  });
});
