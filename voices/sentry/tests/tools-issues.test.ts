import { describe, expect, it } from "vitest";

import { ISSUE_API, ISSUE_PAYMENTS, ISSUE_WEB, EVENT_FULL, PROJECTS, SHORT_ID_ANSWER, TAG_SUMMARY } from "./fixtures.js";
import { fakeSentry, paths, run, voiceWith } from "./fake-sentry.js";

const ORG = "/api/0/organizations/sous-lw";

describe("search_issues", () => {
  const routes = { [`${ORG}/issues/`]: [ISSUE_API, ISSUE_WEB], [`${ORG}/projects/`]: PROJECTS };

  it("returns one line per issue with the fields in the contract's order", async () => {
    const { fetch } = fakeSentry(routes);
    const result = await run(voiceWith(fetch), "search_issues");
    const lines = result.content.split("\n");
    expect(lines[0]).toContain("Untrusted Sentry data");
    expect(lines[1]).toBe("2 issues (period 24h, sort date; shown up to 10)");
    expect(lines[2]).toBe(
      "ES-API-3F1 | es-api | ongoing | error | 1843 | 212 | 2026-12-14 08:01Z | 2026-12-21 17:55Z | TypeError: Cannot read properties of undefined (reading 'zone_id') | stores.views.delivery_zone",
    );
    expect(lines[3]).toContain("STOREFRONT-FRONTEND-9A | storefront-frontend | new | warning | 77 | 31");
  });

  it("sends query, period, sort, limit and environment, and defaults to unresolved issues across all projects", async () => {
    const { fetch, calls } = fakeSentry(routes);
    await run(voiceWith(fetch, { environment: "production" }), "search_issues", { period: "7d", sort: "freq", limit: 25 });
    const params = calls[0]?.url.searchParams;
    expect(params?.get("query")).toBe("is:unresolved");
    expect(params?.get("statsPeriod")).toBe("7d");
    expect(params?.get("sort")).toBe("freq");
    expect(params?.get("limit")).toBe("25");
    expect(params?.get("environment")).toBe("production");
    expect(params?.getAll("project")).toEqual(["-1"]);
  });

  it("lets a call override the default environment", async () => {
    const { fetch, calls } = fakeSentry(routes);
    await run(voiceWith(fetch, { environment: "production" }), "search_issues", { environment: "staging", query: "TypeError" });
    expect(calls[0]?.url.searchParams.get("environment")).toBe("staging");
    expect(calls[0]?.url.searchParams.get("query")).toBe("TypeError");
  });

  it("resolves a project slug to its numeric id once and caches the project list", async () => {
    const { fetch, calls } = fakeSentry(routes);
    const voice = voiceWith(fetch);
    await run(voice, "search_issues", { project: "es-api" });
    await run(voice, "search_issues", { project: "payments" });
    expect(paths(calls).filter((p) => p.endsWith("/projects/"))).toHaveLength(1);
    expect(calls[1]?.url.searchParams.getAll("project")).toEqual(["4501"]);
    expect(calls[2]?.url.searchParams.getAll("project")).toEqual(["4503"]);
  });

  it("rejects a limit above 25 and an unknown period before any request", () => {
    const { fetch, calls } = fakeSentry(routes);
    const voice = voiceWith(fetch);
    const tool = voice.tools.find((t) => t.name === "search_issues");
    expect(tool?.parameters.safeParse({ limit: 26 }).success).toBe(false);
    expect(tool?.parameters.safeParse({ period: "30d" }).success).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("says what to loosen when nothing matches", async () => {
    const { fetch } = fakeSentry({ [`${ORG}/issues/`]: [] });
    const result = await run(voiceWith(fetch), "search_issues");
    expect(result.content).toContain("0 issues");
    expect(result.content).toContain("Widen the period");
  });

  it("reports an unknown project without searching", async () => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch), "search_issues", { project: "nope" });
    expect(result.is_error).toBe(true);
    expect(paths(calls)).not.toContain(`${ORG}/issues/`);
  });
});

describe("the projects allowlist on search_issues", () => {
  const routes = { [`${ORG}/issues/`]: [ISSUE_API, ISSUE_WEB, ISSUE_PAYMENTS], [`${ORG}/projects/`]: PROJECTS };

  it("refuses a project outside the list without any request", async () => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch, { projects: ["es-api"] }), "search_issues", { project: "payments" });
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("limited to the Sentry project es-api");
    expect(calls).toHaveLength(0);
  });

  it("filters to every allowed project when none is named, and drops results from others", async () => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch, { projects: ["es-api", "storefront-frontend"] }), "search_issues");
    expect(calls.find((c) => c.url.pathname.endsWith("/issues/"))?.url.searchParams.getAll("project")).toEqual(["4501", "4502"]);
    expect(result.content).toContain("ES-API-3F1");
    expect(result.content).not.toContain("PAYMENTS-1");
  });

  it.each(["project:payments", "is:unresolved !project:es-api", "level:error (project:payments OR x)", "project_id:4503", "PROJECT : payments"])(
    "refuses a project term in the query: %s",
    async (query) => {
      const { fetch, calls } = fakeSentry(routes);
      const result = await run(voiceWith(fetch, { projects: ["es-api"] }), "search_issues", { query });
      expect(result.is_error).toBe(true);
      expect(calls).toHaveLength(0);
    },
  );

  it("does not refuse a word that merely contains project", async () => {
    const { fetch } = fakeSentry(routes);
    const result = await run(voiceWith(fetch, { projects: ["es-api"] }), "search_issues", { query: "subproject failed" });
    expect(result.is_error).not.toBe(true);
  });
});

describe("get_issue", () => {
  const routes = {
    [`${ORG}/shortids/ES-API-3F1/`]: SHORT_ID_ANSWER,
    [`${ORG}/issues/5120001/`]: ISSUE_API,
    [`${ORG}/issues/5120001/tags/`]: TAG_SUMMARY,
    [`${ORG}/issues/5120001/events/latest/`]: EVENT_FULL,
    [`${ORG}/issues/5120003/`]: ISSUE_PAYMENTS,
    [`${ORG}/shortids/PAYMENTS-1/`]: { groupId: "5120003" },
  };

  it("summarises the issue, then the exception with in-app frames only, innermost first", async () => {
    const { fetch } = fakeSentry(routes);
    const out = (await run(voiceWith(fetch), "get_issue", { issue: "ES-API-3F1" })).content;
    expect(out).toContain("ES-API-3F1: TypeError: Cannot read properties of undefined (reading 'zone_id')");
    expect(out).toContain("culprit: stores.views.delivery_zone");
    expect(out).toContain("project es-api | level error | unresolved/ongoing | priority high");
    expect(out).toContain("first seen 2026-12-14 08:01Z | last seen 2026-12-21 17:55Z | events 1843 | users 212");
    expect(out).toContain("first release es-api@2026.12.14 | last release es-api@2026.12.20");
    expect(out).toContain("events per hour, last 24h, oldest first: 0,0,1,0,0,2,4,9,14,20,31,40,52,47,38,30,25,22,18,15,11,8,6,3");
    expect(out).toContain("top release: es-api@2026.12.20 (1500), es-api@2026.12.14 (300), es-api@2026.12.17 (40)");
    expect(out).not.toContain("es-api@old");
    expect(out).toContain("top transaction: /api/v1/stores/{id}/zones/ (1700)");
    expect(out).not.toContain("top url");
    expect(out).toContain("top browser: Chrome 120.0 (600)");
    expect(out).toContain("exception: TypeError: Cannot read properties of undefined (reading 'zone_id') (+1 earlier in the chain)");
    expect(out).toContain("in-app frames, innermost first (2 of 2):\n  stores/services/zones.py:31 in resolve_zone\n  stores/views.py:88 in delivery_zone");
    expect(out).not.toContain("django/core");
    expect(out).not.toContain("rest_framework");
    expect(out).toContain("source of top frame: return store.zone.zone_id");
  });

  it("ends with the permalink, shows the last eight breadcrumbs cut to 200 characters, and leaves out raw event data", async () => {
    const { fetch } = fakeSentry(routes);
    const out = (await run(voiceWith(fetch), "get_issue", { issue: "ES-API-3F1" })).content;
    expect(out.endsWith("permalink: https://sous-lw.sentry.io/issues/5120001/")).toBe(true);
    expect(out).toContain("last 8 breadcrumbs:");
    expect(out).not.toContain("SELECT 1");
    expect(out).toContain("POST https://pay.example.com/charge -> 502");
    expect(out).not.toContain("card=4111");
    expect(out).toMatch(/auth error x{150,}…/);
    expect(out).not.toContain("hunter2");
    expect(out).not.toContain("customer@example.com");
    expect(out).not.toContain("203.0.113.9");
  });

  it("takes a numeric id with no short-id lookup", async () => {
    const { fetch, calls } = fakeSentry(routes);
    await run(voiceWith(fetch), "get_issue", { issue: "5120001" });
    expect(paths(calls).some((p) => p.includes("/shortids/"))).toBe(false);
  });

  it("stays within max_chars, keeps the permalink, and marks the cut", async () => {
    const { fetch } = fakeSentry(routes);
    const out = (await run(voiceWith(fetch, { max_chars: 500 }), "get_issue", { issue: "ES-API-3F1" })).content;
    expect(out.length).toBeLessThanOrEqual(500);
    expect(out).toMatch(/… truncated \(\d+ more\)\npermalink: /);
  });

  it("still answers when the tags or the latest event cannot be read", async () => {
    const { fetch } = fakeSentry({ [`${ORG}/issues/5120001/`]: ISSUE_API });
    const result = await run(voiceWith(fetch), "get_issue", { issue: "5120001" });
    expect(result.is_error).not.toBe(true);
    expect(result.content).toContain("tags unavailable");
    expect(result.content).toContain("latest event unavailable");
    expect(result.content).toContain("events 1843");
  });

  it("says when an event has no in-app frames, and shows no library frames", async () => {
    const event = { ...EVENT_FULL, entries: [{ type: "exception", data: { values: [{ type: "Error", value: "x", stacktrace: { frames: [{ filename: "lib.js", function: "f", lineNo: 1, inApp: false }] } }] } }] };
    const { fetch } = fakeSentry({ ...routes, [`${ORG}/issues/5120001/events/latest/`]: event });
    const out = (await run(voiceWith(fetch), "get_issue", { issue: "5120001" })).content;
    expect(out).toContain("in-app frames: none");
    expect(out).not.toContain("lib.js");
  });

  it.each([["../../x"], ["a b"], ["//evil.example.com"], ["ES-API-3F1/../../x"]])("refuses %s as an issue id without any request", async (issue) => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch), "get_issue", { issue });
    expect(result.is_error).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("refuses an issue in a project outside the list, after reading only its detail", async () => {
    const { fetch, calls } = fakeSentry(routes);
    const result = await run(voiceWith(fetch, { projects: ["es-api"] }), "get_issue", { issue: "PAYMENTS-1" });
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("not allowed to read");
    expect(result.content).not.toContain("Webhook");
    expect(paths(calls).some((p) => p.includes("/events/") || p.includes("/tags/"))).toBe(false);
  });

  it("maps a 404 for an unknown short id to an actionable message", async () => {
    const { fetch } = fakeSentry(routes);
    const result = await run(voiceWith(fetch), "get_issue", { issue: "ES-API-ZZZ" });
    expect(result.is_error).toBe(true);
    expect(result.content).toContain("(404)");
    expect(result.content).toContain("search_issues");
  });
});
