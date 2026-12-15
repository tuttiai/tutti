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

  // Stateless installation tokens are ghs_APPID_JWT, about 520 characters (GitHub changelog, 2 October 2026).
  describe("stateless GitHub App installation tokens", () => {
    const b64 = (n: number): string => "aB3_x-Z9".repeat(Math.ceil(n / 8)).slice(0, n);
    const header = "ey" + "J" + b64(34);
    const payload = "ey" + "J" + b64(300);
    const sig = b64(150);
    const stateless = "ghs" + "_" + "1234567" + "_" + header + "." + payload + "." + sig;

    it("redacts the whole token, including its underscores, dashes and dots", () => {
      expect(SecretsManager.redact("token " + stateless + " end")).toBe("token [REDACTED] end");
    });

    it("leaves no fragment of the token behind", () => {
      const out = SecretsManager.redact("Authorization failed for " + stateless);
      expect(out).toBe("Authorization failed for [REDACTED]");
      expect(out).not.toContain(payload.slice(0, 20));
    });

    it("keeps a full stop that ends the sentence after the token", () => {
      expect(SecretsManager.redact("failed with " + stateless + ".")).toBe("failed with [REDACTED].");
    });

    it("redacts it inside an object", () => {
      expect(SecretsManager.redactObject({ t: stateless })).toEqual({ t: "[REDACTED]" });
    });

    it("redacts it after a newline, tab or carriage return, in plain text and through redactObject", () => {
      for (const sep of ["\n", "\t", "\r", "\r\n"]) {
        expect(SecretsManager.redact("out:" + sep + stateless)).toBe("out:" + sep + "[REDACTED]");
        expect(SecretsManager.redactObject({ o: "out:" + sep + stateless })).toEqual({ o: "out:" + sep + "[REDACTED]" });
        expect(SecretsManager.redactObject(["a" + sep + stateless + sep + "b"])).toEqual(["a" + sep + "[REDACTED]" + sep + "b"]);
      }
    });

    it("redacts it when a word character or underscore sits directly in front", () => {
      expect(SecretsManager.redact("token_" + stateless)).toBe("token_[REDACTED]");
      expect(SecretsManager.redact("Bearer_" + stateless)).toBe("Bearer_[REDACTED]");
    });

    it("redacts it when the app id is not numeric", () => {
      for (const appId of ["Iv1abc123", "Iv23liAbCdEf", "app", "a1B2c3"]) {
        const token = "ghs" + "_" + appId + "_" + header + "." + payload + "." + sig;
        expect(SecretsManager.redact("x " + token + " y")).toBe("x [REDACTED] y");
        expect(SecretsManager.redactObject({ a: "k\n" + token })).toEqual({ a: "k\n[REDACTED]" });
      }
    });

    it("keeps a full stop that ends the sentence after a non-numeric app id token", () => {
      const token = "ghs" + "_" + "Iv1abc123" + "_" + header + "." + payload + "." + sig;
      expect(SecretsManager.redact("failed with " + token + ".")).toBe("failed with [REDACTED].");
    });

    it("keeps a sentence-ending full stop after a legacy ghs_ token", () => {
      const legacy = SECRETS["GitHub server-to-server token"] ?? "";
      expect(SecretsManager.redact("used " + legacy + ".")).toBe("used [REDACTED].");
    });
  });

  it("does not redact ordinary snake_case words that start with a GitHub prefix", () => {
    const text = [
      "ghs_this_is_a_long_snake_case_identifier",
      "github_pat_ and github_personal_access_token_helper",
      "ghp_some_variable_name_that_is_quite_long_indeed",
    ].join("\n");
    expect(SecretsManager.redact(text)).toBe(text);
  });

  describe("every documented GitHub token format", () => {
    const base62 = "aB3xZ9".repeat(6).slice(0, 36);
    const formats: Record<string, string> = {
      "personal access token (classic)": "ghp" + "_" + base62,
      "OAuth access token": "gho" + "_" + base62,
      "GitHub App user access token": "ghu" + "_" + base62,
      "GitHub App installation token (legacy)": "ghs" + "_" + base62,
      "GitHub App refresh token": "ghr" + "_" + base62,
      "fine-grained personal access token": "github" + "_pat_" + "11AAAAAAA0" + "_" + "x".repeat(59),
      "stateless installation token": "ghs" + "_" + "1234567" + "_" + "eyJhbGciOiJSUzI1NiJ9" + "." + "eyJpc3MiOiIxMjM0NTY3In0" + "." + "c2lnbmF0dXJl-_x".repeat(8),
    };

    for (const [name, token] of Object.entries(formats)) {
      it(`redacts a ${name} in every position`, () => {
        expect(SecretsManager.redact(token)).toBe("[REDACTED]");
        expect(SecretsManager.redact("a\n" + token + "\nb")).toBe("a\n[REDACTED]\nb");
        expect(SecretsManager.redactObject({ k: "a\n" + token + "\nb" })).toEqual({ k: "a\n[REDACTED]\nb" });
        expect(SecretsManager.redactObject({ k: "a\t" + token })).toEqual({ k: "a\t[REDACTED]" });
      });
    }

    it("leaves ordinary prose and identifiers alone", () => {
      const text = "ghs_ is the prefix, ghp is short, github_pat is a name; use ghs_helper_function_name_for_tokens and gho_callback_handler_for_oauth_flow_v2.";
      expect(SecretsManager.redact(text)).toBe(text);
      expect(SecretsManager.redactObject({ t: "a\n" + text })).toEqual({ t: "a\n" + text });
    });
  });
});
