import { describe, it, expect } from "vitest";

import { DEFAULT_MAX_UPLOAD_BYTES, HARD_MAX_UPLOAD_BYTES, LinearVoiceConfigSchema } from "../src/index.js";

describe("LinearVoiceConfigSchema", () => {
  it("accepts api_key, files_dir and a cap", () => {
    const config = { api_key: "lin_api_x", files_dir: "/data/files", max_upload_bytes: 1024 };
    expect(LinearVoiceConfigSchema.parse(config)).toEqual(config);
  });

  it("accepts an empty configuration, because the key falls back to the environment", () => {
    expect(LinearVoiceConfigSchema.parse({})).toEqual({});
  });

  it("rejects an empty key, a cap over the hard maximum and an unknown key", () => {
    expect(() => LinearVoiceConfigSchema.parse({ api_key: "" })).toThrow();
    expect(() => LinearVoiceConfigSchema.parse({ max_upload_bytes: HARD_MAX_UPLOAD_BYTES + 1 })).toThrow();
    expect(() => LinearVoiceConfigSchema.parse({ token: "x" })).toThrow();
  });

  it("defaults the cap to 20 MiB", () => {
    expect(DEFAULT_MAX_UPLOAD_BYTES).toBe(20 * 1024 * 1024);
  });
});
