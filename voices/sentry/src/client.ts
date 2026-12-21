import type { z } from "zod";

import { MISSING_TOKEN_MESSAGE, SHAPE_MESSAGE, refusalMessage } from "./utils/errors.js";

/** The `fetch` the voice calls. Injected so tests never reach a network. */
export type SentryFetch = (input: string, init: RequestInit) => Promise<Response>;

/** An answer from Sentry, or the sentence to hand the model instead. */
export type SentryResult<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

/** One GET. `path` is under `/api/0`; `what` names its subject in any failure, such as `issue 123`. */
export interface SentryRequest {
  readonly path: string;
  readonly query?: URLSearchParams;
  readonly what: string;
}

/** The one method every tool calls through. The voice only reads, so there is only GET. */
export interface SentryClient {
  get<T>(request: SentryRequest, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<SentryResult<T>>;
}

/** Options for {@link createSentryClient}. */
export interface SentryClientOptions {
  /** The region's https origin, already checked by the config schema. */
  readonly base_url: string;
  /** The auth token; undefined makes every call answer with how to set one. */
  readonly auth_token: string | undefined;
  /** How long one request may take. */
  readonly timeout_ms: number;
  /** The `fetch` to call. Defaults to the global one. */
  readonly fetch?: SentryFetch | undefined;
}

/** The request init: the token in `Authorization` only, no redirects, a bounded wait. */
function initFor(token: string, timeoutMs: number): RequestInit {
  return {
    method: "GET",
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    // The token must never follow a redirect to another host.
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  };
}

/** The body as JSON when it parses, and as text either way, for the refusal's detail. */
async function readBody(response: Response): Promise<{ readonly json: unknown; readonly text: string }> {
  const text = await response.text();
  try {
    return { json: JSON.parse(text) as unknown, text };
  } catch {
    return { json: undefined, text };
  }
}

/** Sentry's own message: JSON `detail`, or a short plain-text body, never an HTML page. */
function detailOf(body: { readonly json: unknown; readonly text: string }): string | undefined {
  const { json, text } = body;
  if (typeof json === "object" && json !== null) {
    const said = new Map<string, unknown>(Object.entries(json)).get("detail");
    if (typeof said === "string" && said.length > 0) return said;
    return undefined;
  }
  const trimmed = text.trim();
  return trimmed === "" || trimmed.startsWith("<") ? undefined : trimmed;
}

/** Seconds from a `Retry-After` header, or undefined. */
function retryAfterOf(response: Response): number | undefined {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : undefined;
}

/** Why `fetch` itself failed, as a sentence. */
function unreachable(error: unknown, what: string, timeoutMs: number): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return `Sentry did not answer ${what} within ${String(timeoutMs)} ms, so the voice stopped waiting. Try again with a narrower request.`;
  }
  return `Could not reach Sentry for ${what}: the connection failed or was redirected. Check the voice's base_url, then try again.`;
}

/**
 * The URL for a request, or undefined when it would leave the configured origin. Callers encode
 * every segment they take from the model; this is the second check.
 */
function urlFor(origin: URL, request: SentryRequest): URL | undefined {
  const url = new URL(`/api/0${request.path}`, origin);
  if (url.origin !== origin.origin || !url.pathname.startsWith("/api/0/")) return undefined;
  const search = request.query?.toString() ?? "";
  url.search = search;
  return url;
}

/**
 * Build the client every Sentry tool calls through.
 *
 * Requests go only to `<base_url>/api/0/...`: a request whose address resolves anywhere else is
 * refused before it is sent. Every failure, a missing token included, comes back as a sentence
 * rather than a throw, because a tool never throws. The token appears only in the `Authorization`
 * header, is never sent across a redirect, and is scrubbed from every message Sentry sends back.
 * The voice never paginates: callers ask for a limit and take one page.
 *
 * @param options - The origin, the token, the timeout and the `fetch` to call.
 * @returns The client.
 *
 * @example
 * const client = createSentryClient({ base_url: "https://de.sentry.io", auth_token: "sntrys_...", timeout_ms: 20_000 });
 */
export function createSentryClient(options: SentryClientOptions): SentryClient {
  const origin = new URL(options.base_url);
  const token = options.auth_token;
  const fetchImpl = options.fetch ?? fetch;

  return {
    async get<T>(request: SentryRequest, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<SentryResult<T>> {
      if (token === undefined || token.length === 0) return { ok: false, message: MISSING_TOKEN_MESSAGE };
      const url = urlFor(origin, request);
      if (url === undefined) return { ok: false, message: `Refused ${request.what}: the request would leave ${origin.origin}, the only address this voice calls.` };
      let response: Response;
      let body: { readonly json: unknown; readonly text: string };
      try {
        response = await fetchImpl(url.toString(), initFor(token, options.timeout_ms));
        // Inside the try: the timeout can fire while a long result is still streaming in.
        body = await readBody(response);
      } catch (error) {
        return { ok: false, message: unreachable(error, request.what, options.timeout_ms) };
      }
      if (!response.ok) {
        return { ok: false, message: refusalMessage({ status: response.status, detail: detailOf(body), retryAfter: retryAfterOf(response) }, request.what, token) };
      }
      const parsed = schema.safeParse(body.json);
      return parsed.success ? { ok: true, data: parsed.data } : { ok: false, message: SHAPE_MESSAGE };
    },
  };
}
