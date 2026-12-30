import { describe, expect, it } from "vitest";

import { GcloudVoiceConfigSchema, HARD_MAX_BYTES_SCANNED, HARD_MAX_ENTRIES, HARD_MAX_WINDOW_HOURS } from "../src/index.js";
import { PROJECT, voiceWith } from "./fake-gcloud.js";

describe("GcloudVoiceConfigSchema", () => {
  it("accepts a project alone, and every option", () => {
    expect(GcloudVoiceConfigSchema.safeParse({ project: PROJECT }).success).toBe(true);
    const all = GcloudVoiceConfigSchema.safeParse({
      project: PROJECT,
      log_view: "locations/eu/buckets/my_bucket/views/_AllLogs",
      dataset: "logs_linked",
      service_account_key: "{}",
      max_entries: HARD_MAX_ENTRIES,
      max_rows: 500,
      max_window_hours: HARD_MAX_WINDOW_HOURS,
      max_bytes_scanned: HARD_MAX_BYTES_SCANNED,
      query_timeout_ms: 300_000,
      max_chars: 40_000,
    });
    expect(all.success).toBe(true);
  });

  it.each([
    ["no project", {}],
    ["a project with capitals", { project: "My-Project-123" }],
    ["a project that is too short", { project: "abc" }],
    ["a project ending in a hyphen", { project: "my-project-123-" }],
    ["a log view that climbs out", { project: PROJECT, log_view: "locations/global/buckets/_Default/views/../x" }],
    ["a log view with a query", { project: PROJECT, log_view: "locations/global/buckets/_Default/views/a?x=1" }],
    ["a dataset with a dot", { project: PROJECT, dataset: "other.logs" }],
    ["a dataset starting with a digit", { project: PROJECT, dataset: "1logs" }],
    ["too many entries", { project: PROJECT, max_entries: HARD_MAX_ENTRIES + 1 }],
    ["too many rows", { project: PROJECT, max_rows: 501 }],
    ["a window past 31 days", { project: PROJECT, max_window_hours: 745 }],
    ["more than 200 GiB", { project: PROJECT, max_bytes_scanned: HARD_MAX_BYTES_SCANNED + 1 }],
    ["a timeout past five minutes", { project: PROJECT, query_timeout_ms: 300_001 }],
    ["a cap below 500 characters", { project: PROJECT, max_chars: 499 }],
    ["a cap above 40000 characters", { project: PROJECT, max_chars: 40_001 }],
    ["an unknown option", { project: PROJECT, url: "https://example.com" }],
  ])("refuses %s", (_label, config) => {
    expect(GcloudVoiceConfigSchema.safeParse(config).success).toBe(false);
  });

  it("is checked again by the constructor, so an unknown option cannot slip past", () => {
    expect(() => voiceWith(fetch, { max_entries: 9999 })).toThrow();
  });

  it("declares the network permission and exactly two tools, neither destructive", () => {
    const voice = voiceWith(fetch);
    expect(voice.required_permissions).toEqual(["network"]);
    expect(voice.tools.map((tool) => tool.name)).toEqual(["read_log_entries", "query_logs"]);
    expect(voice.tools.every((tool) => tool.destructive !== true)).toBe(true);
  });
});
