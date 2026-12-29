/**
 * Responses shaped like the ones Sentry's API v0 sends, cut to the fields the voice reads plus a
 * few it must ignore. Numbers that Sentry sends as strings (`count`, project `id`) are strings here.
 */

export const PROJECTS = [
  { id: "4501", slug: "es-api", name: "es-api", platform: "python-django" },
  { id: "4502", slug: "storefront-frontend", name: "storefront-frontend", platform: "javascript-astro" },
  { id: "4503", slug: "payments", name: "payments", platform: "python" },
];

function hours(counts: readonly number[]): [number, number][] {
  return counts.map((n, i) => [1_766_300_000 + i * 3600, n]);
}

export const ISSUE_API = {
  id: "5120001",
  shortId: "ES-API-3F1",
  title: "TypeError: Cannot read properties of undefined (reading 'zone_id')",
  culprit: "stores.views.delivery_zone",
  permalink: "https://sous-lw.sentry.io/issues/5120001/",
  level: "error",
  status: "unresolved",
  substatus: "ongoing",
  priority: "high",
  isPublic: false,
  platform: "python",
  type: "error",
  count: "1843",
  userCount: 212,
  firstSeen: "2026-12-14T08:01:44.000000Z",
  lastSeen: "2026-12-21T17:55:09.000000Z",
  numComments: 0,
  project: { id: "4501", name: "es-api", slug: "es-api", platform: "python-django" },
  metadata: { type: "TypeError", value: "Cannot read properties of undefined", filename: "stores/views.py" },
  firstRelease: { version: "es-api@2026.12.14", dateCreated: "2026-12-14T07:50:00Z" },
  lastRelease: { version: "es-api@2026.12.20", dateCreated: "2026-12-20T09:10:00Z" },
  stats: { "24h": hours([0, 0, 1, 0, 0, 2, 4, 9, 14, 20, 31, 40, 52, 47, 38, 30, 25, 22, 18, 15, 11, 8, 6, 3]) },
};

export const ISSUE_WEB = {
  ...ISSUE_API,
  id: "5120002",
  shortId: "STOREFRONT-FRONTEND-9A",
  title: "ChunkLoadError: Loading chunk 412 failed",
  culprit: "/checkout",
  permalink: "https://sous-lw.sentry.io/issues/5120002/",
  level: "warning",
  substatus: "new",
  count: "77",
  userCount: 31,
  project: { id: "4502", name: "storefront-frontend", slug: "storefront-frontend", platform: "javascript-astro" },
};

export const ISSUE_PAYMENTS = {
  ...ISSUE_API,
  id: "5120003",
  shortId: "PAYMENTS-1",
  title: "Webhook signature mismatch",
  culprit: "payments.webhooks",
  permalink: "https://sous-lw.sentry.io/issues/5120003/",
  project: { id: "4503", name: "payments", slug: "payments", platform: "python" },
};

export const SHORT_ID_ANSWER = { organizationSlug: "sous-lw", projectSlug: "es-api", groupId: "5120001", shortId: "ES-API-3F1", group: ISSUE_API };

export const TAG_SUMMARY = [
  { key: "environment", name: "Environment", totalValues: 1843, topValues: [{ key: "environment", name: "production", value: "production", count: 1800, lastSeen: "2026-12-21T17:55:09Z" }, { key: "environment", name: "staging", value: "staging", count: 43 }] },
  { key: "release", name: "Release", totalValues: 1843, topValues: [{ name: "es-api@2026.12.20", value: "es-api@2026.12.20", count: 1500 }, { name: "es-api@2026.12.14", value: "es-api@2026.12.14", count: 300 }, { name: "es-api@2026.12.17", value: "es-api@2026.12.17", count: 40 }, { name: "es-api@old", value: "es-api@old", count: 3 }] },
  { key: "transaction", name: "Transaction", totalValues: 1843, topValues: [{ name: "/api/v1/stores/{id}/zones/", value: "/api/v1/stores/{id}/zones/", count: 1700 }] },
  { key: "url", name: "URL", totalValues: 1843, topValues: [{ name: "https://api.example.com/api/v1/stores/9/zones/", value: "https://api.example.com/api/v1/stores/9/zones/", count: 12 }] },
  { key: "browser", name: "Browser", totalValues: 900, topValues: [{ name: "Chrome 120.0", value: "Chrome 120.0", count: 600 }] },
];

function frame(file: string, fn: string, line: number, inApp: boolean, context?: [number, string][]): Record<string, unknown> {
  return { filename: file, absPath: `/app/${file}`, module: file.replace(/\.py$/, "").replace(/\//g, "."), function: fn, lineNo: line, colNo: null, inApp, context: context ?? [], vars: { secret_field: "hunter2" } };
}

export const EVENT_FULL = {
  id: "a1b2c3d4e5f60718293a4b5c6d7e8f90",
  eventID: "a1b2c3d4e5f60718293a4b5c6d7e8f90",
  groupID: "5120001",
  dateCreated: "2026-12-21T17:55:09.123000Z",
  title: "TypeError: Cannot read properties of undefined",
  message: "",
  platform: "python",
  user: { id: "77", email: "customer@example.com", ip_address: "203.0.113.9" },
  tags: [
    { key: "environment", value: "production" },
    { key: "release", value: "es-api@2026.12.20" },
    { key: "transaction", value: "/api/v1/stores/{id}/zones/" },
    { key: "url", value: "https://api.example.com/api/v1/stores/9/zones/?token=abc123" },
    { key: "browser", value: "Chrome 120.0" },
    { key: "os", value: "Windows 10" },
  ],
  entries: [
    {
      type: "exception",
      data: {
        values: [
          { type: "KeyError", value: "'zone'", stacktrace: { frames: [frame("stores/models.py", "get_zone", 12, true)] } },
          {
            type: "TypeError",
            value: "Cannot read properties of undefined (reading 'zone_id')",
            module: "builtins",
            stacktrace: {
              frames: [
                frame("django/core/handlers/base.py", "get_response", 55, false),
                frame("stores/views.py", "delivery_zone", 88, true, [[87, "    zone = store.zone"], [88, "    return JsonResponse({'zone_id': zone.zone_id})"], [89, ""]]),
                frame("rest_framework/views.py", "dispatch", 509, false),
                frame("stores/services/zones.py", "resolve_zone", 31, true, [[30, "    if not store:"], [31, "    return store.zone.zone_id"]]),
              ],
            },
            mechanism: { type: "generic", handled: false },
          },
        ],
      },
    },
    {
      type: "breadcrumbs",
      data: {
        values: [
          { timestamp: "2026-12-21T17:54:50Z", type: "default", category: "query", level: "info", message: "SELECT 1" },
          { timestamp: "2026-12-21T17:54:51Z", type: "default", category: "console", level: "info", message: "a" },
          { timestamp: "2026-12-21T17:54:52Z", type: "default", category: "console", level: "info", message: "b" },
          { timestamp: "2026-12-21T17:54:53Z", type: "default", category: "console", level: "info", message: "c" },
          { timestamp: "2026-12-21T17:54:54Z", type: "default", category: "console", level: "info", message: "d" },
          { timestamp: "2026-12-21T17:54:55Z", type: "default", category: "console", level: "info", message: "e" },
          { timestamp: "2026-12-21T17:54:56Z", type: "default", category: "console", level: "warning", message: "f" },
          { timestamp: "2026-12-21T17:54:57Z", type: "http", category: "httplib", level: "info", message: null, data: { url: "https://pay.example.com/charge?card=4111", method: "POST", status_code: 502 } },
          { timestamp: "2026-12-21T17:54:58Z", type: "default", category: "auth", level: "error", message: "x".repeat(400) },
        ],
      },
    },
    { type: "request", data: { url: "https://api.example.com/api/v1/stores/9/zones/?token=abc123", method: "GET", query: [["token", "abc123"]], headers: [["Authorization", "Bearer secret"]] } },
  ],
};

export const EVENT_LIST = [
  { id: "a1b2c3d4e5f60718293a4b5c6d7e8f90", eventID: "a1b2c3d4e5f60718293a4b5c6d7e8f90", message: "TypeError: Cannot read properties of undefined", dateCreated: "2026-12-21T17:55:09Z", tags: [{ key: "release", value: "es-api@2026.12.20" }, { key: "transaction", value: "/api/v1/stores/{id}/zones/" }] },
  { id: "0f9e8d7c6b5a40312233445566778899", eventID: "0f9e8d7c6b5a40312233445566778899", title: "TypeError", dateCreated: "2026-12-21T17:40:00Z", tags: [{ key: "release", value: "es-api@2026.12.20" }, { key: "url", value: "https://api.example.com/x?y=1" }] },
];

export const TAG_VALUES = [
  { key: "release", name: "es-api@2026.12.14", value: "es-api@2026.12.14", count: 300, lastSeen: "2026-12-20T10:00:00Z", firstSeen: "2026-12-14T08:00:00Z" },
  { key: "release", name: "es-api@2026.12.20", value: "es-api@2026.12.20", count: 1500, lastSeen: "2026-12-21T17:55:09Z", firstSeen: "2026-12-20T09:20:00Z" },
];

export const RELEASES = [
  { version: "es-api@2026.12.20", shortVersion: "2026.12.20", dateCreated: "2026-12-20T09:10:00Z", dateReleased: null, newGroups: 4, commitCount: 12, lastDeploy: { environment: "production", dateFinished: "2026-12-20T09:30:00Z", name: "deploy 88" }, projects: [{ slug: "es-api" }] },
  { version: "es-api@2026.12.17", dateCreated: "2026-12-17T09:10:00Z", newGroups: 0, commitCount: 3, lastDeploy: null, projects: [{ slug: "es-api" }] },
];
