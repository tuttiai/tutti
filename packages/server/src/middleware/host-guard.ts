import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

/** Options for {@link registerHostGuard}. */
export interface HostGuardOptions {
  /** Interface the server binds to; the guard only applies to loopback binds. */
  bind_host: string;
  /** Path prefixes (unauthenticated subtrees) the guard protects. */
  protected_prefixes: readonly string[];
}

const LOOPBACK_NAMES = ["localhost", "127.0.0.1", "::1", "[::1]"] as const;

/** True when `host` names a loopback-only interface. */
export function isLoopbackBind(host: string): boolean {
  const h = host.toLowerCase();
  return (LOOPBACK_NAMES as readonly string[]).includes(h) || h.startsWith("127.");
}

/** Strip the port from a `Host` header and lower-case it, keeping `[::1]` brackets. */
function hostname(header: string): string {
  const h = header.trim().toLowerCase();
  if (h.startsWith("[")) {
    const end = h.indexOf("]");
    return end === -1 ? h : h.slice(0, end + 1);
  }
  const colon = h.indexOf(":");
  return colon === -1 ? h : h.slice(0, colon);
}

function isProtected(url: string, prefixes: readonly string[]): boolean {
  const q = url.indexOf("?");
  const path = q === -1 ? url : url.slice(0, q);
  return prefixes.some((p) => path === p || path.startsWith(p + "/"));
}

/**
 * Reject requests to the unauthenticated subtrees whose `Host` is not a
 * loopback name, defeating DNS rebinding against a loopback-bound server.
 *
 * @remarks
 * A page on `attacker.example` that rebinds its name to 127.0.0.1 reaches
 * the server same-origin, so CORS does not apply, and the studio event
 * stream needs no bearer. Browsers always send the real `Host`, so
 * checking it closes that route. Authenticated routes need no check
 * because the attacker has no key. Servers bound to another interface
 * are untouched: their callers legitimately use any name.
 *
 * @param app - Fastify instance.
 * @param options - See {@link HostGuardOptions}.
 */
export function registerHostGuard(app: FastifyInstance, options: HostGuardOptions): void {
  if (!isLoopbackBind(options.bind_host) || options.protected_prefixes.length === 0) return;
  const allowed = new Set<string>([...LOOPBACK_NAMES, hostname(options.bind_host)]);

  app.addHook("onRequest", async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isProtected(request.url, options.protected_prefixes)) return;
    const header = request.headers.host;
    if (header === undefined || allowed.has(hostname(header))) return;
    await reply.code(403).send({
      error: "host_not_allowed",
      message: "Host header is not a loopback name. Open the server via localhost or 127.0.0.1.",
    });
  });
}
