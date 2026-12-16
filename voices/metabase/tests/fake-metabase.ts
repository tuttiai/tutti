import { vi } from "vitest";
import type { Tool, ToolResult } from "@tuttiai/types";

import { MetabaseVoice, type MetabaseFetch, type MetabaseVoiceConfig } from "../src/index.js";

/** A fake key, shaped like a real one so the scrubbing is exercised. */
export const KEY = "mb_FAKEtestKey0123456789abcdefABCDEF0123456789=";
export const BASE = "https://metabase.example.com";
export const CONTEXT = { session_id: "s", agent_name: "a" };

/** A JSON answer. */
export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** A plain-text answer, as Metabase sends its generic 403. */
export function text(status: number, body: string): Response {
  return new Response(body, { status, headers: { "content-type": "text/plain" } });
}

/** What a route answers: a body (sent as JSON 200, or 202 for a query), or a function making a response. */
export type Answer = unknown;

/** A recorded call. */
export interface Call {
  readonly method: string;
  readonly url: URL;
  readonly init: RequestInit;
  readonly body: unknown;
}

/** A query's answer as Metabase sends it. */
export function dataset(cols: readonly string[], rows: readonly (readonly unknown[])[]): Record<string, unknown> {
  return { status: "completed", row_count: rows.length, data: { cols: cols.map((name) => ({ name, display_name: name })), rows } };
}

function respond(answer: Answer, method: string): Response {
  if (typeof answer === "function") return (answer as () => Response)();
  return json(method === "POST" ? 202 : 200, answer);
}

/**
 * A fake `fetch` answering by `METHOD /api/path`; anything else is Metabase's plain-text 404.
 *
 * @param routes - The answers, such as `{ "GET /api/database": { data: [...] } }`.
 */
export function fakeMetabase(routes: Record<string, Answer>): { fetch: MetabaseFetch; calls: Call[] } {
  const calls: Call[] = [];
  const answers = new Map(Object.entries(routes));
  const fetchImpl = vi.fn<MetabaseFetch>((input, init) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, init, body });
    const answer = answers.get(`${method} ${url.pathname}`);
    return Promise.resolve(answer === undefined ? text(404, "Not found.") : respond(answer, method));
  });
  return { fetch: fetchImpl, calls };
}

/** A voice over a fake `fetch`. */
export function voiceWith(fetchImpl: MetabaseFetch, config: Partial<MetabaseVoiceConfig> = {}): MetabaseVoice {
  return new MetabaseVoice({ url: BASE, api_key: KEY, ...config }, { fetch: fetchImpl });
}

/** Parse raw input with the tool's own schema, as the runtime does, then run it. */
export async function run(voice: MetabaseVoice, name: string, raw: unknown = {}): Promise<ToolResult> {
  const found: Tool | undefined = voice.tools.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no tool ${name}`);
  return found.execute(found.parameters.parse(raw), CONTEXT);
}
