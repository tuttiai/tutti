import { vi } from "vitest";
import type { Tool, ToolResult } from "@tuttiai/types";

import { LinearVoice, type LinearFetch, type LinearVoiceConfig } from "../src/index.js";

/** A fake key, shaped like a real one so the scrubbing is exercised. */
export const KEY = "lin_api_FAKEtestkey0123456789abcdefABCDEF012345";
export const CONTEXT = { session_id: "s", agent_name: "a" };

/** A JSON answer. */
export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

/** What the fake answers for one GraphQL operation: data, or a whole response. */
export type Handler = Record<string, unknown> | Response;

/** A recorded call: the operation name (or `PUT`), URL, init and parsed variables. */
export interface Call {
  op: string;
  url: string;
  init: RequestInit;
  variables: Record<string, unknown>;
}

/** A fake `fetch` answering each GraphQL operation by name; anything else is a 200 for the upload PUT. */
export function fakeLinear(handlers: Record<string, Handler>): { fetch: LinearFetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl = vi.fn<LinearFetch>((url, init) => {
    if (typeof init.body !== "string") {
      calls.push({ op: "PUT", url, init, variables: {} });
      return Promise.resolve(new Response(null, { status: 200 }));
    }
    const body = JSON.parse(init.body) as { query: string; variables: Record<string, unknown> };
    const op = /(?:query|mutation) (\w+)/.exec(body.query)?.[1] ?? "?";
    calls.push({ op, url, init, variables: body.variables });
    const handler = handlers[op];
    if (handler === undefined) return Promise.resolve(json(200, { errors: [{ message: `unexpected ${op}` }] }));
    return Promise.resolve(handler instanceof Response ? handler : json(200, { data: handler }));
  });
  return { fetch: fetchImpl, calls };
}

/** A voice over a fake `fetch`. */
export function voiceWith(fetchImpl: LinearFetch, config: LinearVoiceConfig = {}): LinearVoice {
  return new LinearVoice({ api_key: KEY, ...config }, { fetch: fetchImpl });
}

/** Parse raw input with the tool's own schema, as the runtime does, then run it. */
export async function run(voice: LinearVoice, name: string, raw: unknown): Promise<ToolResult> {
  const found: Tool | undefined = voice.tools.find((candidate) => candidate.name === name);
  if (found === undefined) throw new Error(`no tool ${name}`);
  return found.execute(found.parameters.parse(raw), CONTEXT);
}

export const CARD = {
  identifier: "PAT-1", title: "Checkout fails", url: "https://linear.app/x/issue/PAT-1", updatedAt: "2026-12-01T10:00:00.000Z",
  state: { name: "Todo", type: "unstarted" }, labels: { nodes: [{ name: "bug" }] },
};
export const TEAM = { teams: { nodes: [{ id: "team-1", key: "PAT" }] } };
export const LABELS = { issueLabels: { nodes: [{ id: "l-bug", name: "Bug", team: { key: "PAT" } }, { id: "l-ready", name: "agent-ready", team: null }] } };
export const STATES = { workflowStates: { nodes: [{ id: "s-prog", name: "In Progress", type: "started", position: 2 }, { id: "s-todo", name: "Todo", type: "unstarted", position: 1 }] } };
export const ISSUE_REF = { issue: { id: "issue-uuid", identifier: "PAT-1", team: { key: "PAT" } } };
