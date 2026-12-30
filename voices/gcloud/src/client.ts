import type { z } from "zod";

import type { TokenSource } from "./token.js";
import { refusalMessage, SHAPE_MESSAGE, type Api } from "./utils/errors.js";
import type { Result } from "./utils/format.js";
import { messageOf, send, type GoogleFetch } from "./utils/http.js";
import type { Redactor } from "./utils/redactor.js";

/**
 * The two hosts a token is ever sent to, fixed here. No address comes from the options or from a
 * tool argument, so nothing a model says can aim a request elsewhere. (The third host, the token
 * endpoint, is a constant in credentials.ts.)
 */
const HOSTS: Readonly<Record<Api, string>> = {
  logging: "https://logging.googleapis.com",
  bigquery: "https://bigquery.googleapis.com",
};

/** One call: a POST with a JSON body to a fixed host. `what` names its subject in any failure. */
export interface GoogleRequest {
  readonly api: Api;
  /** The path under the host, built by the voice from validated options. */
  readonly path: string;
  readonly body: unknown;
  readonly what: string;
  /** How long to wait for this call, when it may run longer than the usual limit. */
  readonly timeout_ms?: number;
}

/** The one method every tool calls through. */
export interface GoogleClient {
  call<T>(request: GoogleRequest, schema: z.ZodType<T, unknown>): Promise<Result<T>>;
}

/** What {@link createGoogleClient} needs. */
export interface GoogleClientOptions {
  readonly tokens: TokenSource;
  readonly fetch: GoogleFetch;
  readonly timeout_ms: number;
  readonly redactor: Redactor;
}

/**
 * Build the client both tools call through.
 *
 * Every failure comes back as a sentence rather than a throw, because a tool never throws. The
 * access token appears only in the `authorization` header and is scrubbed from every message.
 *
 * @param options - The token source, the `fetch`, the timeout and the redactor.
 * @returns The client.
 */
export function createGoogleClient(options: GoogleClientOptions): GoogleClient {
  return {
    async call<T>(request: GoogleRequest, schema: z.ZodType<T, unknown>): Promise<Result<T>> {
      const token = await options.tokens.get();
      if (!token.ok) return token;
      const headers = { authorization: `Bearer ${token.data}`, "content-type": "application/json", accept: "application/json" };
      const init = { method: "POST", headers, body: JSON.stringify(request.body) };
      const sent = await send(options.fetch, { url: `${HOSTS[request.api]}${request.path}`, init, what: request.what }, request.timeout_ms ?? options.timeout_ms);
      if (!sent.ok) return sent;
      const { status, json } = sent.data;
      if (status === 401) options.tokens.invalidate();
      if (status < 200 || status >= 300) return { ok: false, message: refusalMessage({ status, detail: messageOf(json), api: request.api }, request.what, options.redactor) };
      const parsed = schema.safeParse(json);
      return parsed.success ? { ok: true, data: parsed.data } : { ok: false, message: SHAPE_MESSAGE };
    },
  };
}
