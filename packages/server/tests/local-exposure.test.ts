import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { defineGraph, END, TuttiRuntime } from "@tuttiai/core";
import type { ChatResponse, ScoreConfig } from "@tuttiai/types";

import { createServer } from "../src/index.js";
import { buildTestServer, textResponse } from "./helpers.js";

type App = Awaited<ReturnType<typeof buildTestServer>>["app"];

/** GET with an explicit Host header; resolves with the status as soon as headers arrive. */
function statusWithHost(address: string, path: string, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request(address + path, { headers: { host } }, (res) => {
      resolve(res.statusCode ?? 0);
      req.destroy();
    });
    req.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "ECONNRESET") return;
      reject(err);
    });
    req.end();
  });
}

const reply: ChatResponse = textResponse("ok");

describe("local exposure of the unauthenticated studio subtree", () => {
  let app: App | undefined;
  let distDir: string;

  beforeEach(() => {
    distDir = mkdtempSync(join(tmpdir(), "studio-exposure-"));
    mkdirSync(join(distDir, "assets"));
    writeFileSync(join(distDir, "index.html"), "<html><body>STUDIO</body></html>");
    writeFileSync(join(distDir, ".env"), "SECRET_TOKEN=hunter2");
    writeFileSync(join(distDir, "assets", ".hidden"), "HIDDEN_VALUE");
  });

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
    rmSync(distDir, { recursive: true, force: true });
  });

  it("refuses a rebound Host on /studio when bound to loopback", async () => {
    ({ app } = await buildTestServer([reply], { config: { studio_dist_dir: distDir } }));
    const res = await app.inject({ method: "GET", url: "/studio", headers: { host: "attacker.example:3847" } });
    expect(res.statusCode).toBe(403);
  });

  it("accepts loopback Host values and the configured host on /studio", async () => {
    ({ app } = await buildTestServer([reply], { config: { studio_dist_dir: distDir } }));
    for (const host of ["localhost:3847", "127.0.0.1:4747", "[::1]:3847", "LOCALHOST"]) {
      const res = await app.inject({ method: "GET", url: "/studio", headers: { host } });
      expect(res.statusCode, host).toBe(200);
    }
  });

  it("does not check Host when bound to a non-loopback interface", async () => {
    ({ app } = await buildTestServer([reply], {
      config: { studio_dist_dir: distDir, host: "0.0.0.0" },
    }));
    const res = await app.inject({ method: "GET", url: "/studio", headers: { host: "192.168.1.20:3847" } });
    expect(res.statusCode).toBe(200);
  });

  it("refuses a rebound Host on the /studio/events stream", async () => {
    const score: ScoreConfig = {
      provider: { chat: () => Promise.resolve(reply) },
      agents: { entry: { name: "entry", model: "m", system_prompt: "s", voices: [] } },
    };
    const runtime = new TuttiRuntime(score);
    const graph = runtime.createGraph(
      defineGraph("x").node("x", { name: "x", model: "m", system_prompt: "s", voices: [] }).edge("x", END).build(),
    );
    app = await createServer({
      port: 0,
      host: "127.0.0.1",
      runtime,
      agent_name: "entry",
      api_key: "k",
      graph_runner: graph,
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    expect(await statusWithHost(address, "/studio/events", "attacker.example")).toBe(403);
    expect(await statusWithHost(address, "/studio/events", "localhost")).toBe(200);
  });

  // Documented behaviour (the whole /studio subtree is exempt from bearer
  // auth), so it is left for the owner: any host that can reach the port
  // reads every graph node output. Remove `.fails` once the stream needs a key.
  it.fails("requires a bearer on the /studio/events stream", async () => {
    const score: ScoreConfig = {
      provider: { chat: () => Promise.resolve(reply) },
      agents: { entry: { name: "entry", model: "m", system_prompt: "s", voices: [] } },
    };
    const runtime = new TuttiRuntime(score);
    const graph = runtime.createGraph(
      defineGraph("x").node("x", { name: "x", model: "m", system_prompt: "s", voices: [] }).edge("x", END).build(),
    );
    app = await createServer({
      port: 0,
      host: "127.0.0.1",
      runtime,
      agent_name: "entry",
      api_key: "k",
      graph_runner: graph,
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    expect(await statusWithHost(address, "/studio/events", "localhost")).toBe(401);
  });

  it("does not serve dotfiles from the studio bundle directory", async () => {
    ({ app } = await buildTestServer([reply], { config: { studio_dist_dir: distDir } }));
    for (const url of ["/studio/.env", "/studio/assets/.hidden", "/studio/%2eenv"]) {
      const res = await app.inject({ method: "GET", url });
      expect(res.body, url).not.toContain("hunter2");
      expect(res.body, url).not.toContain("HIDDEN_VALUE");
    }
  });
});
