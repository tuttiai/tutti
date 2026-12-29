import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { buildEnvExample } from "../src/secrets.js";
import { buildDaytonaGitignore, buildDaytonaScript, buildDevcontainer, generateDaytonaBundle } from "../src/targets/daytona.js";
import { buildDeployScript, buildDockerCompose, buildDockerfile, generateDockerBundle } from "../src/targets/docker.js";
import { buildFlyConfig, generateFlyConfig } from "../src/targets/fly.js";
import { buildModalApp, buildModalDeployScript, generateModalBundle } from "../src/targets/modal.js";
import { DeployConfigSchema, __INTERNAL, type DeployManifest } from "../src/types.js";
import { writeBundleFile } from "../src/write.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function tmp(): string {
  const d = mkdtempSync(resolve(tmpdir(), "tutti-deploy-audit-"));
  dirs.push(d);
  return d;
}
function manifest(overrides: Partial<DeployManifest> = {}): DeployManifest {
  return {
    agent_name: "api",
    target: "docker",
    name: "my-agent",
    region: "auto",
    env: { LOG_LEVEL: "info" },
    secrets: ["API_TOKEN"],
    scale: { minInstances: 0, maxInstances: 3, memory: "512mb" },
    healthCheck: { path: "/health", intervalSeconds: 30 },
    services: { postgres: false, redis: false },
    ...overrides,
  };
}
function readTree(dir: string, base = dir): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) Object.assign(out, readTree(full, base));
    else out[full.slice(base.length)] = readFileSync(full, "utf-8");
  }
  return out;
}

describe("fly.toml escaping", () => {
  it("escapes control characters TOML forbids raw", () => {
    const toml = buildFlyConfig(manifest({ env: { A: "x\ry\u0000z\tq\u007f" } }));
    const line = toml.split("\n").find((l) => l.trim().startsWith("A = "));
    expect(line).toBe('  A = "x\\ry\\u0000z\\tq\\u007f"');
    expect(toml).not.toMatch(/[\r\u0000\u007f]/);
  });

  it("keeps a quote and newline inside the value", () => {
    const toml = buildFlyConfig(manifest({ env: { A: 'v"\n[evil]\nx = 1' } }));
    expect(toml.split("\n").some((l) => l === "[evil]")).toBe(false);
  });
});

describe("manifests built by hand are held to the schema allowlists", () => {
  const bad = 'x"\nUSER root';
  it("refuses an unsafe name in every renderer", () => {
    const m = manifest({ name: bad });
    for (const render of [buildDockerCompose, buildDeployScript, buildFlyConfig, buildModalApp, buildModalDeployScript, buildDevcontainer, buildDaytonaScript]) {
      expect(() => render(m)).toThrow(/unsafe manifest/);
    }
  });

  it("refuses an unsafe region, env name and secret name", () => {
    expect(() => buildFlyConfig(manifest({ region: bad }))).toThrow(/region/);
    expect(() => buildDockerfile(manifest({ env: { "A\nUSER root": "1" } }))).toThrow(/env/);
    expect(() => buildModalApp(manifest({ secrets: ["A, __import__('os')"] }))).toThrow(/secrets/);
  });

  it("accepts what buildDeployManifest produces", () => {
    expect(() => buildFlyConfig(manifest({ region: "ENAM" }))).not.toThrow();
  });

  it("rejects a region that is not a platform id and accepts real ones", () => {
    for (const region of ['a"b', "a b", "a\nb", "-x", ""]) {
      expect(DeployConfigSchema.safeParse({ target: "fly", region }).success).toBe(false);
    }
    for (const region of ["auto", "iad", "us-east-1", "ENAM", "eu_west.1"]) {
      expect(DeployConfigSchema.safeParse({ target: "fly", region }).success).toBe(true);
    }
  });
});

describe("compose and Python quoting", () => {
  it("quotes a value ending in a colon, which YAML reads as a mapping key", () => {
    expect(buildDockerCompose(manifest({ env: { A: "http:" } }))).toContain('- "A=http:"');
  });

  it("escapes the YAML line breaks JSON leaves raw", () => {
    const ls = String.fromCharCode(0x2028);
    const nel = String.fromCharCode(0x85);
    const out = buildDockerCompose(manifest({ env: { A: `a${ls}b${nel}c` } }));
    expect(out.includes(ls) || out.includes(nel)).toBe(false);
    expect(out).toContain("a\\u2028b\\u0085c");
  });

  it("escapes NUL and other control characters in a Python string", () => {
    const py = buildModalApp(manifest({ target: "modal", env: { A: "a\u0000b\u001bc" } }));
    expect(py).not.toMatch(/[\u0000\u001b]/);
    expect(py).toContain("'a\\x00b\\x1bc'");
  });
});

describe("secrets never reach a bundle", () => {
  it("writes secret names but no values, and no secret-named env example values", () => {
    const m = manifest({ target: "modal", env: { LOG_LEVEL: "info" }, secrets: ["API_TOKEN"] });
    const all = [buildDockerCompose(m), buildFlyConfig(m), buildModalApp(m), buildDevcontainer(m)].join("\n");
    expect(all).not.toMatch(/API_TOKEN=(?!\$\{|\.\.\.)\S/);
  });

  it("recognises more credential shapes than the original five", () => {
    const samples = [
      "sk-proj-abcdefghijklmnopqrstuvwx_yz-0123",
      "-----BEGIN RSA PRIVATE KEY-----",
      "AKIAIOSFODNN7EXAMPLE",
      "xoxb-1234567890-abcdefghij",
      `ghs_${"a".repeat(36)}`,
      `sk_live_${"a".repeat(24)}`,
    ];
    for (const sample of samples) {
      expect(__INTERNAL.SECRET_LIKE_PATTERNS.some((p) => p.test(sample))).toBe(true);
    }
    expect(__INTERNAL.SECRET_LIKE_PATTERNS.some((p) => p.test("https://task-management-service.internal"))).toBe(false);
  });

  it("recognises every GitHub token format, including stateless installation tokens", () => {
    const b62 = "aB3xZ9".repeat(6).slice(0, 36);
    const jwt = "eyJhbGciOiJSUzI1NiJ9" + "." + "eyJpc3MiOiIxMjM0NTY3In0" + "." + "c2lnbmF0dXJl-_x".repeat(8);
    const samples = [
      "ghp" + "_" + b62,
      "gho" + "_" + b62,
      "ghu" + "_" + b62,
      "ghs" + "_" + b62,
      "ghr" + "_" + b62,
      "github" + "_pat_" + "11AAAAAAA0" + "_" + "x".repeat(59),
      "ghs" + "_" + "1234567" + "_" + jwt,
      "ghs" + "_" + "Iv1abc123" + "_" + jwt,
      "token\n" + "ghs" + "_" + "1234567" + "_" + jwt,
    ];
    for (const sample of samples) {
      expect(__INTERNAL.SECRET_LIKE_PATTERNS.some((p) => p.test(sample))).toBe(true);
    }
    expect(__INTERNAL.SECRET_LIKE_PATTERNS.some((p) => p.test("ghs_this_is_a_long_snake_case_identifier"))).toBe(false);
  });

  it("the Daytona bundle keeps .env files out of git, as the Docker one keeps them out of the image", () => {
    const ignore = buildDaytonaGitignore().split("\n");
    expect(ignore).toContain(".env");
    expect(ignore).toContain(".env.*");
  });

  it("refuses an env example for a name that is not an env var name", () => {
    expect(() => buildEnvExample(["OK_NAME", "BAD\nNAME=x"])).toThrow(/valid env var name/);
  });
});

describe("output paths stay inside the bundle", () => {
  it("refuses a relative path that leaves the directory", async () => {
    const dir = tmp();
    await expect(writeBundleFile(dir, "../escape.txt", "x")).rejects.toThrow(/outside/);
    await expect(writeBundleFile(dir, "/etc/escape.txt", "x")).rejects.toThrow(/outside/);
  });

  it("does not write through a symlink planted at a bundle file name", async () => {
    const dir = tmp();
    const outside = tmp();
    const victim = join(outside, "victim.txt");
    writeFileSync(victim, "keep");
    symlinkSync(victim, join(dir, "Dockerfile"));
    await expect(generateDockerBundle(manifest(), dir)).rejects.toThrow();
    expect(readFileSync(victim, "utf-8")).toBe("keep");
  });

  it("does not write through a symlinked sub-directory", async () => {
    const dir = tmp();
    const outside = tmp();
    symlinkSync(outside, join(dir, ".devcontainer"));
    await expect(generateDaytonaBundle(manifest({ target: "daytona" }), dir)).rejects.toThrow(/symlink/);
    expect(readdirSync(outside)).toEqual([]);
  });

  it("writes the Fly config inside the directory", async () => {
    const dir = tmp();
    mkdirSync(join(dir, "nested"));
    await generateFlyConfig(manifest(), join(dir, "nested"));
    expect(readdirSync(join(dir, "nested"))).toEqual(["fly.toml"]);
  });
});

describe("determinism", () => {
  it("two runs produce byte-identical bundles for every target", async () => {
    const score = join(tmp(), "tutti.score.ts");
    writeFileSync(score, "export default {};\n");
    const m = manifest({ services: { postgres: true, redis: true }, env: { B: "2", A: "1" } });
    const gens: Array<(out: string) => Promise<void>> = [
      (o) => generateDockerBundle(m, o),
      (o) => generateFlyConfig(m, o),
      (o) => generateModalBundle(m, score, o),
      (o) => generateDaytonaBundle(m, o),
    ];
    for (const gen of gens) {
      const a = tmp();
      const b = tmp();
      await gen(a);
      await gen(b);
      expect(readTree(a)).toEqual(readTree(b));
    }
  });
});
