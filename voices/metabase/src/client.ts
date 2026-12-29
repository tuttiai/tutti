import type { z } from "zod";

import { MISSING_KEY_MESSAGE, SHAPE_MESSAGE, refusalMessage } from "./utils/errors.js";

/** The `fetch` the voice calls. Injected so tests never reach a network. */
export type MetabaseFetch = (input: string, init: RequestInit) => Promise<Response>;

/** An answer from Metabase, or the sentence to hand the model instead. */
export type MetabaseResult<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

/** One request. `path` is under `/api`; `what` names its subject in any failure, such as `table 12`. */
export interface MetabaseRequest {
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly query?: URLSearchParams;
  readonly body?: unknown;
  readonly what: string;
}

/** The one method every tool calls through. */
export interface MetabaseClient {
  call<T>(request: MetabaseRequest, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<MetabaseResult<T>>;
}

/** Options for {@link createMetabaseClient}. */
export interface MetabaseClientOptions {
  /** The instance's https address, already checked by the config schema. */
  readonly url: string;
  /** The API key; undefined makes every call answer with how to set one. */
  readonly api_key: string | undefined;
  /** How long one request may take. */
  readonly timeout_ms: number;
  /** The `fetch` to call. Defaults to the global one. */
  readonly fetch?: MetabaseFetch | undefined;
}

/** The request init: the key in `x-api-key` only, no redirects, a bounded wait. */
function initFor(request: MetabaseRequest, key: string, timeoutMs: number): RequestInit {
  const headers: Record<string, string> = { "x-api-key": key, accept: "application/json" };
  if (request.body !== undefined) headers["content-type"] = "application/json";
  return {
    method: request.method,
    headers,
    ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
    // The key must never follow a redirect to another host.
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

/** Metabase's own message: JSON `message` or `error`, or a short plain-text body, never an HTML page. */
function detailOf(body: { readonly json: unknown; readonly text: string }): string | undefined {
  const { json, text } = body;
  if (typeof json === "object" && json !== null) {
    const record = new Map<string, unknown>(Object.entries(json));
    const said = record.get("message") ?? record.get("error");
    if (typeof said === "string" && said.length > 0) return said;
  }
  if (typeof json === "string" && json.length > 0) return json;
  const trimmed = text.trim();
  return trimmed === "" || trimmed.startsWith("<") ? undefined : trimmed;
}

/** Why `fetch` itself failed, as a sentence. */
function unreachable(error: unknown, what: string, timeoutMs: number): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return `Metabase did not answer ${what} within ${String(timeoutMs)} ms, so the voice stopped waiting. Narrow the query or add a filter, then try again.`;
  }
  return `Could not reach Metabase for ${what}: the connection failed or was redirected. Check the voice's url, then try again.`;
}

/** The address without trailing slashes. A loop, because `/\/+$/` backtracks quadratically on a run of slashes. */
function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url.charAt(end - 1) === "/") end -= 1;
  return url.slice(0, end);
}

/**
 * Build the client every Metabase tool calls through.
 *
 * Every failure, a missing key included, comes back as a sentence rather than a throw, because a
 * tool never throws. The key appears only in the `x-api-key` header, and is scrubbed from every
 * message Metabase sends back.
 *
 * @param options - The address, the key, the timeout and the `fetch` to call.
 * @returns The client.
 *
 * @example
 * const client = createMetabaseClient({ url: "https://metabase.example.com", api_key: "mb_...", timeout_ms: 30_000 });
 */
export function createMetabaseClient(options: MetabaseClientOptions): MetabaseClient {
  const base = withoutTrailingSlashes(options.url);
  const key = options.api_key;
  const fetchImpl = options.fetch ?? fetch;

  return {
    async call<T>(request: MetabaseRequest, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<MetabaseResult<T>> {
      if (key === undefined || key.length === 0) return { ok: false, message: MISSING_KEY_MESSAGE };
      const search = request.query?.toString() ?? "";
      let response: Response;
      let body: { readonly json: unknown; readonly text: string };
      try {
        response = await fetchImpl(`${base}/api${request.path}${search === "" ? "" : `?${search}`}`, initFor(request, key, options.timeout_ms));
        // Inside the try: the timeout can fire while a long result is still streaming in.
        body = await readBody(response);
      } catch (error) {
        return { ok: false, message: unreachable(error, request.what, options.timeout_ms) };
      }
      if (!response.ok) return { ok: false, message: refusalMessage({ status: response.status, detail: detailOf(body) }, request.what, key) };
      const parsed = schema.safeParse(body.json);
      return parsed.success ? { ok: true, data: parsed.data } : { ok: false, message: SHAPE_MESSAGE };
    },
  };
}
