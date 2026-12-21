import { vi } from "vitest";
import type { Tool, ToolResult } from "@tuttiai/types";

import { SentryVoice, type SentryFetch, type SentryVoiceConfig } from "../src/index.js";

/** A fake token, shaped like a real one so the scrubbing is exercised. */
export const TOKEN = "sntrys_FAKEtestToken0123456789abcdefABCDEF0123456789";
export const BASE = "https://de.sentry.io";
export const ORG = "sous-lw";
export const CONTEXT = { session_id: "s", agent_name: "a" };

/** A JSON answer. */
export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

/** A recorded call. */
export interface Call {
  readonly url: URL;
  readonly init: RequestInit;
}

/**
 * A fake `fetch` answering by `/api/0/path` (query ignored); anything else is Sentry's 404.
 *
 * @param routes - The answers by path, a body (sent as 200) or a function making a response.
 */
export function fakeSentry(routes: Record<string, unknown>): { fetch: SentryFetch; calls: Call[] } {
  const calls: Call[] = [];
  const answers = new Map(Object.entries(routes));
  const fetchImpl = vi.fn<SentryFetch>((input, init) => {
    const url = new URL(input);
    calls.push({ url, init });
    const answer = answers.get(url.pathname);
    if (answer === undefined) return Promise.resolve(json(404, { detail: "The requested resource does not exist" }));
    return Promise.resolve(typeof answer === "function" ? (answer as () => Response)() : json(200, answer));
  });
  return { fetch: fetchImpl, calls };
}

/** A voice over a fake `fetch`. */
export function voiceWith(fetchImpl: SentryFetch, config: Partial<SentryVoiceConfig> = {}): SentryVoice {
  return new SentryVoice({ base_url: BASE, org: ORG, auth_token: TOKEN, ...config }, { fetch: fetchImpl });
}

/** Parse raw input with the tool's own schema, as the runtime does, then run it. */
export async function run(voice: SentryVoice, name: string, raw: unknown = {}): Promise<ToolResult> {
  const found: Tool | undefined = voice.tools.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no tool ${name}`);
  return found.execute(found.parameters.parse(raw), CONTEXT);
}

/** The path of every call, for asserting what was and was not requested. */
export function paths(calls: readonly Call[]): string[] {
  return calls.map((call) => call.url.pathname);
}
