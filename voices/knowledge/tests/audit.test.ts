import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tool } from "@tuttiai/types";

import { KnowledgeVoice, KnowledgeVoiceConfigSchema, type KnowledgeFetch } from "../src/index.js";

const TOKEN = "tok/en+secret=1";
const URL_ = "http://kb.internal/agents/a1";
const CONTEXT = { session_id: "s", agent_name: "a" };

function reply(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function tool(fetchImpl: KnowledgeFetch, name: string): Tool {
  const voice = new KnowledgeVoice({ url: URL_, token: TOKEN }, { fetch: fetchImpl });
  const found = voice.tools.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no tool ${name}`);
  return found;
}

async function run(fetchImpl: KnowledgeFetch, name: string, input: Record<string, unknown>): Promise<{ content: string; is_error?: boolean | undefined }> {
  const t = tool(fetchImpl, name);
  return t.execute(t.parameters.parse(input), CONTEXT);
}

afterEach(() => vi.restoreAllMocks());

describe("knowledge audit", () => {
  describe("config url", () => {
    it.each(["http://u:p@kb.internal/a", "http://kb.internal/a?x=1", "http://kb.internal/a#frag"])("rejects %s", (url) => {
      expect(KnowledgeVoiceConfigSchema.safeParse({ url, token: "t" }).success).toBe(false);
    });
    it("still accepts a plain private address", () => {
      expect(KnowledgeVoiceConfigSchema.safeParse({ url: URL_, token: "t" }).success).toBe(true);
    });
  });

  describe("errors", () => {
    it("reports Retry-After on 429", async () => {
      const f = vi.fn<KnowledgeFetch>(async () => reply(429, {}, { "retry-after": "17" }));
      const out = await run(f, "search_knowledge_bases", { query: "x" });
      expect(out.is_error).toBe(true);
      expect(out.content).toContain("17 seconds");
    });
    it("distinguishes 5xx and other 4xx", async () => {
      const five = await run(vi.fn<KnowledgeFetch>(async () => reply(503, {})), "list_knowledge_bases", {});
      expect(five.content).toContain("failed on its side");
      const four = await run(vi.fn<KnowledgeFetch>(async () => reply(422, {})), "list_knowledge_bases", {});
      expect(four.content).toContain("rejected the request");
    });
    it("keeps the fix hint when the service sends its own 401 message", async () => {
      const out = await run(vi.fn<KnowledgeFetch>(async () => reply(401, { message: "nope" })), "list_knowledge_bases", {});
      expect(out.content).toContain("Redeploy the agent");
      expect(out.content).toContain("nope");
    });
    it("scrubs a percent-encoded token echoed by the service", async () => {
      const out = await run(vi.fn<KnowledgeFetch>(async () => reply(400, { message: `bad ${encodeURIComponent(TOKEN)} and ${TOKEN}` })), "list_knowledge_bases", {});
      expect(out.content).not.toContain(TOKEN);
      expect(out.content).not.toContain(encodeURIComponent(TOKEN));
    });
    it("refuses an oversized body without throwing", async () => {
      const huge = new Response("x".repeat(2_000_001), { status: 200 });
      const out = await run(vi.fn<KnowledgeFetch>(async () => huge), "list_knowledge_bases", {});
      expect(out.is_error).toBe(true);
    });
  });

  describe("results", () => {
    const hit = { base: "b", source: "s", title: "t", text: "y".repeat(10_000), score: 1, location: null };
    it("labels passages untrusted and clips long text", async () => {
      const f = vi.fn<KnowledgeFetch>(async () => reply(200, { results: [hit], mode: "keyword", searched: ["b"] }));
      const out = await run(f, "search_knowledge_bases", { query: "x" });
      const body = JSON.parse(out.content) as { notice: string; results: Array<{ text: string }> };
      expect(body.notice).toContain("untrusted");
      expect(body.results[0]?.text.length).toBeLessThan(4_100);
    });
    it("caps facts per entity", async () => {
      const fact = { id: "f", text: "z", object: null, confidence: 1, recorded_at: "now" };
      const entity = { id: "e", kind: "k", name: "n", summary: null, score: 1, facts: Array.from({ length: 50 }, () => fact) };
      const f = vi.fn<KnowledgeFetch>(async () => reply(200, { entities: [entity], mode: "keyword" }));
      const out = await run(f, "search_knowledge_graph", { query: "x" });
      const body = JSON.parse(out.content) as { entities: Array<{ facts: unknown[] }> };
      expect(body.entities[0]?.facts).toHaveLength(20);
    });
    it("rejects a whitespace-only query before any request", () => {
      const f = vi.fn<KnowledgeFetch>();
      expect(() => tool(f, "search_knowledge_bases").parameters.parse({ query: "   " })).toThrow();
      expect(f).not.toHaveBeenCalled();
    });
  });
});
