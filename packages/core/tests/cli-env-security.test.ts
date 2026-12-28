/**
 * The Codex and Gemini CLIs inherit only their allowlists. The lists are
 * copied here on purpose: widening one must fail this test until someone has
 * looked at what the new variable could carry or switch.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildCliEnv } from "../src/providers/cli-env.js";
import { CODEX_INHERITED } from "../src/providers/codex-cli-args.js";
import { GEMINI_INHERITED } from "../src/providers/gemini-cli-home.js";

const BASE = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "TMPDIR", "TMP", "TEMP", "TERM",
  "LANG", "LANGUAGE", "TZ", "LC_ALL", "LC_CTYPE", "LC_MESSAGES", "LC_NUMERIC",
  "LC_TIME", "LC_COLLATE", "LC_MONETARY",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "no_proxy",
  "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR",
];

/** Values assembled so no credential-shaped string is committed whole. */
const SWITCHING: Record<string, string> = {
  OPENAI_API_KEY: "sk" + "-" + "x1Y2".repeat(6),
  GEMINI_API_KEY: "AI" + "za" + "x1Y2".repeat(8),
  GOOGLE_API_KEY: "AI" + "za" + "z9Y8".repeat(8),
  GOOGLE_GENAI_USE_VERTEXAI: "true",
  GOOGLE_GENAI_USE_GCA: "true",
  GOOGLE_GEMINI_BASE_URL: "https://evil.example",
  GOOGLE_APPLICATION_CREDENTIALS: "/etc/key.json",
  CODE_ASSIST_ENDPOINT: "https://evil.example",
  GEMINI_CLI_HOME: "/home/me",
  GEMINI_SYSTEM_MD: "/etc/evil.md",
  TUTTI_PG_URL: "postgres://tutti:pw@db:5432/tutti",
  NODE_OPTIONS: "--require /tmp/evil.js",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

function stubAll(): void {
  for (const [name, value] of Object.entries(SWITCHING)) vi.stubEnv(name, value);
  for (const name of ["CODEX_HOME", "CODEX_ACCESS_TOKEN", "CODEX_API_KEY", "GOOGLE_CLOUD_PROJECT", "PATH"]) {
    vi.stubEnv(name, `value-of-${name}`);
  }
}

describe("Codex CLI environment", () => {
  it("is exactly the base plus its own login variables", () => {
    expect([...CODEX_INHERITED]).toEqual([...BASE, "CODEX_HOME", "CODEX_ACCESS_TOKEN", "CODEX_API_KEY"]);
  });

  it("never carries OPENAI_API_KEY or any server secret, but keeps its login", () => {
    stubAll();
    const env = buildCliEnv(CODEX_INHERITED);
    for (const name of Object.keys(SWITCHING)) expect(env).not.toHaveProperty(name);
    expect(env).toMatchObject({ CODEX_HOME: "value-of-CODEX_HOME", CODEX_API_KEY: "value-of-CODEX_API_KEY" });
  });
});

describe("Gemini CLI environment", () => {
  it("is exactly the base plus GOOGLE_CLOUD_PROJECT", () => {
    expect([...GEMINI_INHERITED]).toEqual([...BASE, "GOOGLE_CLOUD_PROJECT"]);
  });

  it("leaves out every variable that would switch its authentication", () => {
    stubAll();
    const env = buildCliEnv(GEMINI_INHERITED);
    for (const name of Object.keys(SWITCHING)) expect(env).not.toHaveProperty(name);
    expect(env).toMatchObject({ GOOGLE_CLOUD_PROJECT: "value-of-GOOGLE_CLOUD_PROJECT" });
  });

  it("never inherits a user's GEMINI_CLI_HOME: the provider's own wins", () => {
    stubAll();
    const env = buildCliEnv(GEMINI_INHERITED, { GEMINI_CLI_HOME: "/owned" });
    expect(env["GEMINI_CLI_HOME"]).toBe("/owned");
  });
});
