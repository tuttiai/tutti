import { afterEach, describe, it, expect, vi } from "vitest";

const warn = vi.hoisted(() => vi.fn());

vi.mock("@tuttiai/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tuttiai/core")>();
  return {
    ...actual,
    createLogger: () => ({ warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  };
});

import { dockerEnvInstruction } from "../src/dockerfile-env.js";
import { buildDockerfile } from "../src/targets/docker.js";
import type { DeployManifest } from "../src/types.js";

/**
 * Reads an `ENV KEY="value"` line the way Docker's word processing reads a
 * double-quoted word: `\\`, `\"` and `\$` unescape, any other backslash pair
 * stays as written, and an unescaped `$` would start an expansion (reported
 * as a failure here, since the generator must never leave one).
 */
function readBack(line: string): { key: string; value: string } {
  const match = /^ENV ([A-Z_][A-Z0-9_]*)="(.*)"$/s.exec(line);
  if (!match?.[1] || match[2] === undefined) throw new Error(`not an ENV line: ${line}`);
  const body = match[2];
  let value = "";
  for (let i = 0; i < body.length; i++) {
    const ch = body.charAt(i);
    if (ch === "\\") {
      const next = body.charAt(i + 1);
      if (next === "\\" || next === '"' || next === "$") {
        value += next;
        i++;
      } else {
        value += ch;
      }
    } else if (ch === '"' || ch === "$") {
      throw new Error(`unescaped ${ch} in ${line}`);
    } else {
      value += ch;
    }
  }
  return { key: match[1], value };
}

function manifest(env: Record<string, string>): DeployManifest {
  return {
    agent_name: "api",
    target: "docker",
    name: "my-agent",
    region: "auto",
    env,
    secrets: [],
    scale: { minInstances: 0, maxInstances: 3 },
    healthCheck: { path: "/health", intervalSeconds: 30 },
    services: { postgres: false, redis: false },
  };
}

afterEach(() => {
  warn.mockClear();
});

describe("dockerEnvInstruction", () => {
  const awkward = [
    "plain",
    "",
    "two words",
    'say "hi"',
    "it's",
    "$HOME",
    "${X}",
    "$$",
    "price is $5",
    "C:\\path\\to",
    "trailing\\",
    '\\"',
    "\\$HOME",
    "a\\nb",
    "# not a comment",
    "back`tick`",
    "caf\u00e9 \u2603",
  ];

  for (const value of awkward) {
    it(`round-trips ${JSON.stringify(value)}`, () => {
      const line = dockerEnvInstruction("K", value);
      expect(line.includes("\n")).toBe(false);
      expect(readBack(line)).toEqual({ key: "K", value });
    });
  }

  it("leaves plain values exactly as before", () => {
    expect(dockerEnvInstruction("LOG_LEVEL", "debug")).toBe('ENV LOG_LEVEL="debug"');
    expect(dockerEnvInstruction("URL", "http://x.test/a?b=1&c=2")).toBe(
      'ENV URL="http://x.test/a?b=1&c=2"',
    );
  });

  it("escapes backslash, double quote and dollar", () => {
    expect(dockerEnvInstruction("K", '\\"$')).toBe('ENV K="\\\\\\"\\$"');
  });

  it("writes a line feed, carriage return and tab as the old two-character escapes", () => {
    expect(dockerEnvInstruction("K", "a\nb")).toBe('ENV K="a\\nb"');
    expect(dockerEnvInstruction("K", "a\r\nb")).toBe('ENV K="a\\r\\nb"');
    expect(dockerEnvInstruction("K", "a\tb")).toBe('ENV K="a\\tb"');
    for (const value of ["a\nb", "-----BEGIN-----\nabc\n-----END-----", 'q"\\\n']) {
      expect(dockerEnvInstruction("K", value)).toBe(`ENV K=${JSON.stringify(value)}`);
    }
  });

  it("escapes $ and keeps the old newline escapes when both are present", () => {
    expect(dockerEnvInstruction("K", "$HOME\n${X}")).toBe('ENV K="\\$HOME\\n\\${X}"');
  });

  it("warns once per variable with a newline, carriage return or tab, naming it, and not for others", () => {
    dockerEnvInstruction("PEM", "a\nb");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[1])).toMatch(/PEM.*cannot hold a real newline.*\\n, \\r and \\t escapes/);
    warn.mockClear();
    dockerEnvInstruction("TABBED", "a\tb");
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockClear();
    dockerEnvInstruction("PLAIN", "x $y");
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("buildDockerfile env values", () => {
  it("keeps $ literal so Docker does not expand it at build time", () => {
    const dockerfile = buildDockerfile(manifest({ GREETING: "hi $HOME and ${USER}" }));
    expect(dockerfile).toContain('ENV GREETING="hi \\$HOME and \\${USER}"');
  });

  it("renders a value with a newline using the old escapes and warns", () => {
    const dockerfile = buildDockerfile(manifest({ NOTE: "line one\nline two" }));
    expect(dockerfile).toContain('ENV NOTE="line one\\nline two"');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
