import { describe, expect, it } from "vitest";
import { SecretsManager } from "../src/secrets.js";

// Prefixes are joined at runtime so no literal here looks like a real credential to a secret scanner.
const FAKE = "0123456789abcdefghijABCDEFGH";
const SECRETS: Record<string, string> = {
  "Stripe live secret key": "sk_" + "live_" + FAKE,
  "Stripe test secret key": "sk_" + "test_" + FAKE,
  "Stripe live restricted key": "rk_" + "live_" + FAKE,
  "Stripe test restricted key": "rk_" + "test_" + FAKE,
  "Slack bot token": "xox" + "b-1234567890-1234567890123-" + FAKE,
  "Slack user token": "xox" + "p-1234567890-1234567890123-" + FAKE,
  "Slack app token": "xox" + "a-2-" + FAKE,
  "Slack session token": "xox" + "s-1234567890-" + FAKE,
  "Slack app-level token": "xapp" + "-1-A0123456789-1234567890123-" + FAKE,
  "Telegram bot token": "123456789" + ":" + "AAH" + "x".repeat(13) + "_-" + "Y".repeat(17),
  "GitHub OAuth token": "gho" + "_" + "A".repeat(36),
  "GitHub user-to-server token": "ghu" + "_" + "b".repeat(36),
  "GitHub server-to-server token": "ghs" + "_" + "c".repeat(36),
  "GitHub refresh token": "ghr" + "_" + "D".repeat(36),
  "GitHub fine-grained token": "github" + "_pat_" + "E".repeat(22) + "_" + "F".repeat(59),
  "OpenRouter key": "sk-" + "or-v1-" + "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "AWS access key id": "AK" + "IA" + "ABCDEFGHIJKLMNOP",
  "AWS temporary access key id": "AS" + "IA" + "ABCDEFGHIJKLMNOP",
};

describe("SecretsManager additional token formats", () => {
  it.each(Object.entries(SECRETS))("redacts a %s", (_name, secret) => {
    expect(SecretsManager.redact("value is " + secret + " end")).toBe("value is [REDACTED] end");
  });

  it.each(Object.entries(SECRETS))("redacts a %s inside an object", (_name, secret) => {
    const result = SecretsManager.redactObject({ nested: { token: secret }, note: "ok" });
    expect(result).toEqual({ nested: { token: "[REDACTED]" }, note: "ok" });
  });

  it("redacts a Telegram bot token inside a Bot API URL, where it follows a letter", () => {
    const token = SECRETS["Telegram bot token"] ?? "";
    const url = "https://api.telegram.org/bot" + token + "/sendMessage";
    expect(SecretsManager.redact(url)).toBe("https://api.telegram.org/bot[REDACTED]/sendMessage");
  });

  it("redacts a Telegram bot token that ends in a dash", () => {
    const token = "123456789" + ":" + "AAH" + "x".repeat(31) + "-";
    expect(SecretsManager.redact("url /bot" + token + "/getMe")).toBe("url /bot[REDACTED]/getMe");
  });

  it("leaves ordinary prose, ids and timestamps alone", () => {
    const text = [
      "The sky is blue, and task-ids like task_live_status or rk_test are plain words.",
      "uuid 123e4567-e89b-12d3-a456-426614174000 and 2026-12-06T10:15:30.123Z",
      "ratio 12:30 at 123456789:1 and the AKIA prefix on its own, xoxb- alone, ghp_ too",
      "sk_live_ short, github_pat_ short, 1234567890:short",
      "https://example.com/path/with-dashes_and_underscores?id=1234567890",
    ].join("\n");
    expect(SecretsManager.redact(text)).toBe(text);
  });
});
