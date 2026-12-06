import { describe, it, expect } from "vitest";
import { telegramErrorMessage } from "../src/utils/format.js";

// Built at runtime so no literal credential sits in the source.
const TOKENS = [
  "ghp_" + "a".repeat(36),
  "xoxb-" + "1".repeat(12) + "-" + "b".repeat(12),
  "sk_live_" + "c".repeat(24),
  "Bearer " + "z".repeat(30),
];

describe("telegramErrorMessage redaction", () => {
  it("never returns a credential carried in the upstream error", () => {
    const error = Object.assign(new Error("request failed with " + TOKENS.join(" and ")), {
      status: 500,
      code: 500,
      description: "failed with " + TOKENS.join(" and "),
    });

    const text = telegramErrorMessage(error, "context");

    for (const token of TOKENS) expect(text).not.toContain(token);
    expect(text).toContain("[REDACTED]");
  });
});
