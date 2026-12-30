import { createVerify } from "node:crypto";

import { describe, expect, it } from "vitest";

import { parseKey, signAssertion, SCOPE, TOKEN_URI } from "../src/credentials.js";
import { EMAIL, keyText, PRIVATE_PEM, PUBLIC_PEM } from "./fake-gcloud.js";

function parsed(text: string) {
  const result = parseKey(text);
  if (!result.ok) throw new Error(result.message);
  return result.data;
}

describe("parseKey", () => {
  it("reads a key file, including one pasted on a single line", () => {
    const oneLine = keyText();
    expect(oneLine.includes("\n")).toBe(false);
    expect(oneLine).toContain("\\n");
    expect(parsed(oneLine).private_key).toBe(PRIVATE_PEM);
    expect(parsed(keyText({}, 2)).client_email).toBe(EMAIL);
  });

  it.each([
    ["not JSON", "not json at all"],
    ["the wrong type", keyText({ type: "authorized_user" })],
    ["no client_email", keyText({ client_email: null })],
    ["no private_key", keyText({ private_key: null })],
    ["no token_uri", keyText({ token_uri: null })],
  ])("refuses %s, naming nothing of the key", (_label, text) => {
    const result = parseKey(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).not.toContain("BEGIN PRIVATE KEY");
  });

  it.each(["https://evil.example.com/token", "https://oauth2.googleapis.com/token/", "http://oauth2.googleapis.com/token", "https://oauth2.googleapis.com.evil.example/token"])(
    "refuses a token_uri that is not exactly Google's: %s",
    (uri) => {
      const result = parseKey(keyText({ token_uri: uri }));
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.message).toContain(TOKEN_URI);
        expect(result.message).not.toContain(uri);
      }
    },
  );
});

describe("signAssertion", () => {
  it("signs RS256 with claims for the read-only scope, valid for an hour", () => {
    const now = 1_800_000_123_456;
    const result = signAssertion(parsed(keyText()), now);
    if (!result.ok) throw new Error(result.message);
    const [header, claims, signature] = result.data.split(".");
    expect(JSON.parse(Buffer.from(header ?? "", "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const body = JSON.parse(Buffer.from(claims ?? "", "base64url").toString()) as Record<string, unknown>;
    expect(body).toEqual({ iss: EMAIL, scope: SCOPE, aud: TOKEN_URI, iat: 1_800_000_123, exp: 1_800_003_723 });
    expect(SCOPE).toBe("https://www.googleapis.com/auth/cloud-platform.read-only");
    const verifier = createVerify("RSA-SHA256").update(`${header}.${claims}`);
    expect(verifier.verify(PUBLIC_PEM, Buffer.from(signature ?? "", "base64url"))).toBe(true);
  });

  it("answers with a sentence, not a throw, when the private key cannot sign", () => {
    const result = signAssertion(parsed(keyText({ private_key: "not a pem" })), 0);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).not.toContain("not a pem");
  });
});
