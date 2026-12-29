import { z } from "zod";
import { SecretsManager } from "@tuttiai/core";

import { MISSING_KEY_MESSAGE, refusalMessage, type GraphqlIssue } from "./utils/errors.js";

/** Every call goes here and nowhere else; no tool takes an address. */
export const LINEAR_API_URL = "https://api.linear.app/graphql";

const TIMEOUT_MS = 20_000;

/** The `fetch` the voice calls. Injected so tests never reach a network. */
export type LinearFetch = (input: string, init: RequestInit) => Promise<Response>;

/** An answer from Linear, or the sentence to hand the model instead. */
export type LinearResult<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly message: string };

/** One GraphQL call. `what` names its subject in any failure, such as `issue PAT-123`. */
export interface LinearCall {
  readonly document: string;
  readonly variables?: Record<string, unknown>;
  readonly what: string;
}

/** The one method every tool calls through. */
export interface LinearClient {
  graphql<T>(call: LinearCall, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<LinearResult<T>>;
}

/** Options for {@link createLinearClient}. */
export interface LinearClientOptions {
  /** Personal API key. Defaults to LINEAR_API_KEY. */
  readonly api_key?: string | undefined;
  /** The `fetch` to call. Defaults to the global one. */
  readonly fetch?: LinearFetch | undefined;
}

const EnvelopeSchema = z
  .object({
    data: z.unknown().optional(),
    errors: z
      .array(z.object({ message: z.string(), extensions: z.object({ code: z.string().optional(), type: z.string().optional() }).passthrough().optional() }).passthrough())
      .optional(),
  })
  .passthrough();

type Envelope = z.infer<typeof EnvelopeSchema>;

/** Read the GraphQL envelope, which Linear sends on failures too. */
async function envelopeOf(response: Response): Promise<Envelope | undefined> {
  try {
    const parsed = EnvelopeSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** The GraphQL errors of an envelope, as the hint reads them. */
function issuesOf(envelope: Envelope | undefined): GraphqlIssue[] {
  return (envelope?.errors ?? []).map((e) => ({ message: e.message, code: e.extensions?.code ?? e.extensions?.type }));
}

/** The request init: the raw key, a JSON body, no redirects, a bounded wait. */
function initFor(call: LinearCall, key: string): RequestInit {
  return {
    method: "POST",
    // Linear takes a personal API key as the whole header value, with no "Bearer".
    headers: { authorization: key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ query: call.document, variables: call.variables ?? {} }),
    // The key must never follow a redirect to another host.
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
}

const SHAPE_MESSAGE = "Linear answered in a shape this voice does not read. Report it to the voice's maintainers.";

/**
 * Build the client every Linear tool calls through.
 *
 * Every failure, a missing key included, comes back as a sentence rather than a throw, because
 * a tool never throws. The key appears only in the `Authorization` header.
 *
 * @param options - The API key, falling back to LINEAR_API_KEY, and the `fetch` to call.
 * @returns The client.
 *
 * @example
 * const client = createLinearClient({ api_key: "lin_api_..." });
 */
export function createLinearClient(options: LinearClientOptions = {}): LinearClient {
  const key = options.api_key ?? SecretsManager.optional("LINEAR_API_KEY");
  const fetchImpl = options.fetch ?? fetch;

  return {
    async graphql<T>(call: LinearCall, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<LinearResult<T>> {
      if (key === undefined || key.length === 0) return { ok: false, message: MISSING_KEY_MESSAGE };
      let response: Response;
      try {
        response = await fetchImpl(LINEAR_API_URL, initFor(call, key));
      } catch (error) {
        const reason = error instanceof Error && error.name === "TimeoutError" ? `no answer within ${TIMEOUT_MS} ms` : "the connection failed";
        return { ok: false, message: `Could not reach Linear for ${call.what}: ${reason}. Try again shortly.` };
      }
      const envelope = await envelopeOf(response);
      const issues = issuesOf(envelope);
      if (!response.ok || issues.length > 0) {
        const refusal = { status: response.status, retryAfter: response.headers.get("retry-after"), issues };
        return { ok: false, message: refusalMessage(refusal, call.what, key) };
      }
      const parsed = schema.safeParse(envelope?.data);
      return parsed.success ? { ok: true, data: parsed.data } : { ok: false, message: SHAPE_MESSAGE };
    },
  };
}
