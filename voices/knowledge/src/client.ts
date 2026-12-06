import type { z } from "zod";

import type { KnowledgeVoiceConfig } from "./config-schema.js";
import {
  GraphSearchResponseSchema,
  ListBasesResponseSchema,
  SearchResponseSchema,
  type GraphSearchRequest,
  type GraphSearchResponse,
  type ListBasesResponse,
  type SearchRequest,
  type SearchResponse,
} from "./protocol.js";

/** The `fetch` the client calls. Injected so tests never reach a network. */
export type KnowledgeFetch = (input: string, init: RequestInit) => Promise<Response>;

/** An answer from the service, or the sentence to hand the model instead. */
export type KnowledgeResult<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

/** The calls the voice makes. */
export interface KnowledgeClient {
  listBases(): Promise<KnowledgeResult<ListBasesResponse>>;
  search(request: SearchRequest): Promise<KnowledgeResult<SearchResponse>>;
  searchGraph(request: GraphSearchRequest): Promise<KnowledgeResult<GraphSearchResponse>>;
}

const DEFAULT_TIMEOUT_MS = 15_000;
/** A service's own refusal sentence is passed on, but never at any length. */
const MESSAGE_LIMIT = 300;
/** The most of an answer the voice will parse. */
const BODY_LIMIT = 2_000_000;

/**
 * The configured url without a trailing slash, so both paths join cleanly.
 * A loop rather than `/\/+$/`, which backtracks polynomially on a long run of slashes.
 */
function baseOf(url: string): string {
  let base = url;
  while (base.endsWith("/")) base = base.slice(0, -1);
  return base;
}

/** Where a failure happened, without the path: the path names the agent, and the model needs only the host. */
function originOf(url: string): string {
  return new URL(url).origin;
}

/** Replaces every copy of the token, raw or percent-encoded, so a service that echoes it cannot leak it. */
function scrub(text: string, token: string): string {
  return [token, encodeURIComponent(token)].reduce((out, secret) => (secret.length === 0 ? out : out.split(secret).join("[redacted]")), text);
}

/** The service's own `message`, if it sent one, shortened and with the token scrubbed in case it echoed it. */
async function refusalMessage(response: Response, token: string): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null || !("message" in body)) return undefined;
    const message = body.message;
    if (typeof message !== "string" || message.length === 0) return undefined;
    return scrub(message, token).slice(0, MESSAGE_LIMIT);
  } catch {
    return undefined;
  }
}

/** When to retry a 429, from `Retry-After` in seconds, or a generic instruction when the service did not say. */
function retryAdvice(response: Response): string {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0
    ? `Retry-After is ${Math.ceil(seconds)} seconds. Do not retry before then.`
    : "The service gave no Retry-After. Wait a minute before trying again.";
}

/** The sentence for a non-2xx answer, with the fix where there is one. */
async function refusalOf(response: Response, token: string): Promise<string> {
  const said = await refusalMessage(response, token);
  const suffix = said === undefined ? "" : ` The service said: ${said}`;
  const { status } = response;
  if (status === 401 || status === 403) {
    return `The knowledge service refused this agent's token (${status}). Redeploy the agent so it is given a current one.${suffix}`;
  }
  if (status === 404) {
    return `The knowledge service does not know this agent, or has no such feature (404). Redeploy the agent so its address is current.${suffix}`;
  }
  if (status === 429) return `The knowledge service is rate limiting this agent (429). ${retryAdvice(response)}${suffix}`;
  if (status >= 500) return `The knowledge service failed on its side (${status}). Try again shortly, and if it persists, ask its operator.${suffix}`;
  return `The knowledge service rejected the request (${status}). Check the query and bases, then try again.${suffix}`;
}

/** Reads a JSON body, refusing one over the cap before it is parsed. */
async function boundedJson(response: Response): Promise<unknown> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > BODY_LIMIT) throw new Error("body too large");
  const text = await response.text();
  if (text.length > BODY_LIMIT) throw new Error("body too large");
  return JSON.parse(text);
}

/**
 * Build the client for one agent's knowledge service.
 *
 * Every failure comes back as a sentence rather than a throw, because a tool never throws.
 *
 * @param config - The voice's parsed configuration.
 * @param fetchImpl - The `fetch` to call. Defaults to the global one.
 * @returns The client.
 *
 * @example
 * const client = createKnowledgeClient({ url: "http://kb.internal/agents/a1", token: "k" });
 * const found = await client.search({ query: "refund policy", top_k: 5 });
 */
export function createKnowledgeClient(config: KnowledgeVoiceConfig, fetchImpl: KnowledgeFetch = fetch): KnowledgeClient {
  const base = baseOf(config.url);
  const timeout = config.timeout_ms ?? DEFAULT_TIMEOUT_MS;

  async function call<T>(path: string, init: RequestInit, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<KnowledgeResult<T>> {
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${config.token}`, accept: "application/json", ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      const reason = error instanceof Error && error.name === "TimeoutError" ? `no answer within ${timeout} ms` : "the connection failed";
      return { ok: false, message: `Could not reach the knowledge service at ${originOf(base)}: ${reason}. Try again shortly.` };
    }
    if (!response.ok) return { ok: false, message: await refusalOf(response, config.token) };
    try {
      const body = await boundedJson(response);
      const parsed = schema.safeParse(body);
      if (parsed.success) return { ok: true, data: parsed.data };
    } catch {
      // A body that is not JSON is answered below, the same as one of the wrong shape.
    }
    return { ok: false, message: "The knowledge service answered in a shape this voice does not read. Its operator should check the service and voice versions." };
  }

  return {
    listBases: () => call("/bases", { method: "GET" }, ListBasesResponseSchema),
    search: (request) => call("/search", { method: "POST", body: JSON.stringify(request) }, SearchResponseSchema),
    searchGraph: (request) => call("/graph/search", { method: "POST", body: JSON.stringify(request) }, GraphSearchResponseSchema),
  };
}
