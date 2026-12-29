import { describe, expect, it } from "vitest";
import { SecretsManager } from "../src/secrets.js";

// Pieces are joined at runtime so no literal here looks like a real credential to a secret scanner.
const b64 = (n: number): string => "A1b2C3d4".repeat(Math.ceil(n / 8)).slice(0, n);
const SECRETS: Record<string, string> = {
  JWT: "ey" + "J" + b64(20) + "." + "ey" + "J" + b64(30) + "." + b64(43),
  "unsigned JWT": "ey" + "J" + b64(20) + "." + "ey" + "J" + b64(30) + ".",
  "PEM private key": "-----BEGIN " + "RSA PRIVATE KEY-----\nMIIEow" + b64(64) + "\n" + b64(64) + "==\n-----END " + "RSA PRIVATE KEY-----",
  "JSON-escaped PEM key": "-----BEGIN " + "PRIVATE KEY-----\\n" + b64(64) + "\\n-----END " + "PRIVATE KEY-----",
  "GitLab token": "glp" + "at-" + b64(20),
  "npm token": "npm" + "_" + b64(36),
  "SendGrid key": "SG" + "." + b64(22) + "." + b64(43),
  "Stripe webhook secret": "whs" + "ec_" + b64(32),
  "Shopify token": "shp" + "at_" + "ab12".repeat(8),
  "Slack webhook": "https://hooks.slack.com/services/" + "T0A1B2C3D/B0A1B2C3D/" + b64(24),
};

describe("SecretsManager audit additions", () => {
  it.each(Object.entries(SECRETS))("redacts a %s", (_name, secret) => {
    expect(SecretsManager.redact("value is " + secret + " end")).toBe("value is [REDACTED] end");
  });

  it("redacts only the password of a URL with credentials", () => {
    const url = "postgres://app:" + "s3cr3t-pw" + "@db.internal:5432/main";
    expect(SecretsManager.redact(url)).toBe("postgres://app:[REDACTED]@db.internal:5432/main");
  });

  it("leaves URLs without a password alone", () => {
    const text = "https://user@example.com/x and http://example.com/a@b and mailto:me@example.com";
    expect(SecretsManager.redact(text)).toBe(text);
  });
});

describe("SecretsManager on hostile long input", () => {
  const started = (): number => performance.now();
  const LIMIT_MS = 1000;
  it.each([
    ["plain text", "a".repeat(100_000)],
    ["unterminated PEM headers", "-----BEGIN PRIVATE KEY-----".repeat(4000)],
    ["a long JWT prefix", "eyJ" + "a".repeat(100_000)],
    ["scheme separators", "://a:".repeat(20_000)],
    ["a huge URL userinfo", "http://u:" + "p".repeat(100_000)],
    ["a long bearer run", "Bearer " + "a-".repeat(50_000)],
    ["dashes after a slack prefix", "xoxb-" + "-".repeat(100_000)],
  ])("redacts %s within the time bound", (_name, input) => {
    const t0 = started();
    SecretsManager.redact(input);
    expect(performance.now() - t0).toBeLessThan(LIMIT_MS);
  });
});
