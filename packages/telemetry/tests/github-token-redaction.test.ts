import { describe, expect, it } from "vitest";

import { cleanString, sanitiseValue } from "../src/redact.js";

// Prefixes are joined at runtime so no literal here looks like a real credential to a secret scanner.
const b62 = "aB3xZ9".repeat(6).slice(0, 36);
const jwt = "eyJhbGciOiJSUzI1NiJ9" + "." + "eyJpc3MiOiIxMjM0NTY3In0" + "." + "c2lnbmF0dXJl-_x".repeat(8);
const formats: Record<string, string> = {
  "personal access token": "ghp" + "_" + b62,
  "OAuth access token": "gho" + "_" + b62,
  "user access token": "ghu" + "_" + b62,
  "legacy installation token": "ghs" + "_" + b62,
  "refresh token": "ghr" + "_" + b62,
  "fine-grained token": "github" + "_pat_" + "11AAAAAAA0" + "_" + "x".repeat(59),
  "stateless installation token": "ghs" + "_" + "1234567" + "_" + jwt,
  "stateless token, non-numeric app id": "ghs" + "_" + "Iv1abc123" + "_" + jwt,
};

describe("GitHub tokens in span attributes", () => {
  for (const [name, token] of Object.entries(formats)) {
    it(`redacts a ${name}, including after a newline`, () => {
      expect(cleanString("x " + token + " y")).toBe("x [REDACTED] y");
      expect(cleanString("out:\n" + token)).toBe("out:\n[REDACTED]");
      expect(sanitiseValue({ result: "out:\n" + token + "\ndone" })).toEqual({ result: "out:\n[REDACTED]\ndone" });
    });
  }

  it("keeps a full stop that ends the sentence", () => {
    expect(cleanString("failed with " + formats["stateless installation token"] + ".")).toBe("failed with [REDACTED].");
  });

  it("leaves ordinary identifiers alone", () => {
    const text = "ghs_this_is_a_long_snake_case_identifier and ghp_some_variable_name_that_is_quite_long_indeed";
    expect(cleanString(text)).toBe(text);
  });
});
