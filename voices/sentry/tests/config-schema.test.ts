import { describe, expect, it } from "vitest";

import { HARD_MAX_CHARS, SentryVoice, SentryVoiceConfigSchema } from "../src/index.js";

const BASE = { base_url: "https://de.sentry.io", org: "sous-lw" };

describe("SentryVoiceConfigSchema", () => {
  it("accepts the required options and every optional one", () => {
    const parsed = SentryVoiceConfigSchema.safeParse({ ...BASE, auth_token: "sntrys_x", projects: ["es-api", "storefront-frontend"], environment: "production", max_chars: HARD_MAX_CHARS });
    expect(parsed.success).toBe(true);
  });

  it.each([
    ["plain http", "http://de.sentry.io"],
    ["credentials in the address", "https://user:pass@de.sentry.io"],
    ["a path", "https://de.sentry.io/api/0"],
    ["a query string", "https://de.sentry.io/?x=1"],
    ["a fragment", "https://de.sentry.io/#x"],
    ["an IPv4 address", "https://203.0.113.9"],
    ["an IPv6 address", "https://[2001:db8::1]"],
    ["localhost", "https://localhost"],
    ["an internal host", "https://sentry.internal"],
    ["not an address", "de.sentry.io"],
  ])("refuses a base_url with %s", (_label, base_url) => {
    expect(SentryVoiceConfigSchema.safeParse({ ...BASE, base_url }).success).toBe(false);
  });

  it.each([
    ["an org that is a path", { org: "../x" }],
    ["an org with a slash", { org: "a/b" }],
    ["an empty project list", { projects: [] }],
    ["a project that is a path", { projects: ["a/b"] }],
    ["max_chars too small", { max_chars: 10 }],
    ["max_chars too large", { max_chars: HARD_MAX_CHARS + 1 }],
    ["an unknown option", { write: true }],
  ])("refuses %s", (_label, extra) => {
    expect(SentryVoiceConfigSchema.safeParse({ ...BASE, ...extra }).success).toBe(false);
  });

  it("requires base_url and org", () => {
    expect(SentryVoiceConfigSchema.safeParse({ org: "x" }).success).toBe(false);
    expect(SentryVoiceConfigSchema.safeParse({ base_url: BASE.base_url }).success).toBe(false);
  });
});

describe("SentryVoice contract", () => {
  it("implements the Voice interface with six tools, none destructive", () => {
    const voice = new SentryVoice({ ...BASE, auth_token: "sntrys_x" });
    expect(voice.name).toBe("sentry");
    expect(voice.required_permissions).toEqual(["network"]);
    expect(voice.tools.map((tool) => tool.name)).toEqual(["search_issues", "get_issue", "list_issue_events", "get_event", "tag_values", "list_releases"]);
    expect(voice.tools.every((tool) => tool.destructive !== true && tool.description.length > 0)).toBe(true);
  });

  it("refuses an unknown option even when the schema was skipped", () => {
    expect(() => new SentryVoice({ ...BASE, write: true } as never)).toThrow();
  });
});
