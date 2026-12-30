import type { Result } from "./format.js";

/** The `fetch` the voice calls. Injected so tests never reach a network. */
export type GoogleFetch = (input: string, init: RequestInit) => Promise<Response>;

/** What Google sent back: the status, the body as JSON when it parses, and as text either way. */
export interface RawReply {
  readonly status: number;
  readonly json: unknown;
  readonly text: string;
}

/** One request to send. */
export interface Outgoing {
  readonly url: string;
  readonly init: RequestInit;
  /** Names the subject in a failure, such as `the log entries`. */
  readonly what: string;
}

/** Why `fetch` itself failed, as a sentence. The error's own text is left out: it can quote a URL. */
function unreachable(error: unknown, what: string, timeoutMs: number): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return `Google did not answer ${what} within ${String(timeoutMs)} ms, so the voice stopped waiting. Narrow the filter, the window or the query, then try again.`;
  }
  return `Could not reach Google for ${what}: the connection failed or was redirected. Try again, and report it if it repeats.`;
}

/**
 * Send one request with no redirects and a bounded wait, and read the whole body.
 *
 * @param fetchImpl - The `fetch` to call.
 * @param outgoing - The address, the init and what it is for.
 * @param timeoutMs - How long to wait, the body included.
 * @returns The reply, or the sentence for a failure to get one.
 */
export async function send(fetchImpl: GoogleFetch, outgoing: Outgoing, timeoutMs: number): Promise<Result<RawReply>> {
  try {
    // redirect: "error" so a bearer token or an assertion can never follow a redirect to another host.
    const response = await fetchImpl(outgoing.url, { ...outgoing.init, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
    // Inside the try: the timeout can fire while a long body is still streaming in.
    const text = await response.text();
    return { ok: true, data: { status: response.status, json: parseJson(text), text } };
  } catch (error) {
    return { ok: false, message: unreachable(error, outgoing.what, timeoutMs) };
  }
}

/** The text as JSON, or undefined when it is not. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown; // JSON.parse returns unknown data; callers check it with zod.
  } catch {
    return undefined;
  }
}

/**
 * Google's own short message from an error body: `error.message`, or `error_description`.
 *
 * @param json - The parsed body.
 * @returns The message, or undefined when the body has none.
 */
export function messageOf(json: unknown): string | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const top = new Map<string, unknown>(Object.entries(json));
  const inner = top.get("error");
  if (typeof inner === "object" && inner !== null) {
    const said = new Map<string, unknown>(Object.entries(inner)).get("message");
    if (typeof said === "string" && said.length > 0) return said;
  }
  const described = top.get("error_description");
  if (typeof described === "string" && described.length > 0) return described;
  return typeof inner === "string" && inner.length > 0 ? inner : undefined;
}
