import { describe, expect, it } from "vitest";
import { CodexCliProvider, GeminiCliProvider } from "@tuttiai/core";

import {
  buildStartProvider,
  START_PROVIDERS,
  startCodexCliOptions,
  startGeminiCliOptions,
} from "../src/start-provider.js";
import { readStartState } from "../src/start-state.js";

function reader(vars: Record<string, string>): (key: string) => string | undefined {
  const map = new Map(Object.entries(vars));
  return (key) => map.get(key);
}

const paths = readStartState(reader({ TUTTI_STATE_DIR: "/state" }));

describe("codex-cli and gemini-cli providers", () => {
  it("lists both names as accepted", () => {
    expect(START_PROVIDERS).toContain("codex-cli");
    expect(START_PROVIDERS).toContain("gemini-cli");
    expect(() => buildStartProvider("bedrock")).toThrow(/codex-cli, gemini-cli/);
  });

  it("builds each provider", () => {
    expect(buildStartProvider("codex-cli")).toBeInstanceOf(CodexCliProvider);
    expect(buildStartProvider("gemini-cli")).toBeInstanceOf(GeminiCliProvider);
  });
});

describe("startCodexCliOptions", () => {
  it("uses <dir>/codex when CODEX_HOME is not set", () => {
    expect(startCodexCliOptions(paths, reader({}))).toEqual({ codex_home: "/state/codex" });
  });

  it("leaves a CODEX_HOME that is already set alone", () => {
    expect(startCodexCliOptions(paths, reader({ CODEX_HOME: "/login" }))).toEqual({});
  });

  it("changes nothing without a usable state directory", () => {
    expect(startCodexCliOptions(undefined, reader({}))).toEqual({});
  });
});

describe("startGeminiCliOptions", () => {
  it("prefers TUTTI_GEMINI_CLI_HOME", () => {
    expect(startGeminiCliOptions(paths, reader({ TUTTI_GEMINI_CLI_HOME: "/login" }))).toEqual({ home: "/login" });
  });

  it("falls back to <dir>/gemini-cli, then to the provider default", () => {
    expect(startGeminiCliOptions(paths, reader({}))).toEqual({ home: "/state/gemini-cli" });
    expect(startGeminiCliOptions(undefined, reader({}))).toEqual({});
  });
});
