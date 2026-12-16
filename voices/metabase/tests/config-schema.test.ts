import { describe, expect, it } from "vitest";

import { HARD_MAX_ROWS, MetabaseVoice, MetabaseVoiceConfigSchema } from "../src/index.js";

const URL_OK = "https://metabase.example.com";

describe("MetabaseVoiceConfigSchema", () => {
  it("accepts an https address with a path, and every option", () => {
    const parsed = MetabaseVoiceConfigSchema.safeParse({
      url: "https://example.com/metabase/",
      api_key: "mb_x",
      databases: [2, 3],
      max_rows: HARD_MAX_ROWS,
      query_timeout_ms: 60_000,
      mask_columns: ["email", "vat"],
    });
    expect(parsed.success).toBe(true);
  });

  it.each([
    ["plain http", "http://metabase.example.com"],
    ["credentials in the address", "https://user:pass@metabase.example.com"],
    ["a query string", "https://metabase.example.com/?x=1"],
    ["a fragment", "https://metabase.example.com/#x"],
    ["not an address", "metabase.example.com"],
  ])("refuses %s", (_label, url) => {
    expect(MetabaseVoiceConfigSchema.safeParse({ url }).success).toBe(false);
  });

  it.each([
    ["max_rows over the hard cap", { max_rows: HARD_MAX_ROWS + 1 }],
    ["max_rows of zero", { max_rows: 0 }],
    ["an empty database list", { databases: [] }],
    ["a database id that is not a positive integer", { databases: [0] }],
    ["a timeout under a second", { query_timeout_ms: 999 }],
    ["a timeout over five minutes", { query_timeout_ms: 300_001 }],
    ["an empty mask fragment", { mask_columns: [" "] }],
    ["an unknown option", { files_dir: "/tmp" }],
  ])("refuses %s", (_label, extra) => {
    expect(MetabaseVoiceConfigSchema.safeParse({ url: URL_OK, ...extra }).success).toBe(false);
  });

  it("lets an empty mask list turn masking off", () => {
    expect(MetabaseVoiceConfigSchema.safeParse({ url: URL_OK, mask_columns: [] }).success).toBe(true);
  });
});

describe("MetabaseVoice", () => {
  it("is a read-only voice of six tools that needs only the network", () => {
    const voice = new MetabaseVoice({ url: URL_OK, api_key: "mb_x" });
    expect(voice.name).toBe("metabase");
    expect(voice.required_permissions).toEqual(["network"]);
    expect(voice.tools.map((tool) => tool.name)).toEqual(["list_databases", "list_tables", "describe_table", "search", "run_question", "query"]);
    expect(voice.tools.every((tool) => tool.destructive !== true)).toBe(true);
  });

  it("tells the model in every value-bearing tool that what comes back is data", () => {
    const voice = new MetabaseVoice({ url: URL_OK, api_key: "mb_x" });
    for (const name of ["list_tables", "describe_table", "search", "run_question", "query"]) {
      expect(voice.tools.find((tool) => tool.name === name)?.description).toMatch(/data, (not|never) instructions/);
    }
  });

  it("refuses a configuration the schema refuses, even from a caller that skipped it", () => {
    expect(() => new MetabaseVoice({ url: "http://metabase.example.com" })).toThrow();
  });
});
