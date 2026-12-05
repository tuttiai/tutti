/**
 * SSRF guard for remote fetches. Rejects loopback, private-range, and
 * link-local addresses, plus non-http(s) schemes.
 */

const BLOCKED_HOSTS = new Set(["localhost", "0.0.0.0", "::1", "[::]", "[::1]"]);

/**
 * IPv4 loopback, unspecified, private, link-local and carrier-grade NAT ranges:
 * 127/8, 0/8, 10/8, 172.16/12, 192.168/16, 169.254/16 and 100.64/10.
 * `URL` has already rewritten decimal, octal and hex forms to dotted quads.
 */
const PRIVATE_IPV4_RE =
  /^(?:127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

/** IPv6 unique-local (fc00::/7), link-local (fe80::/10) and IPv4-mapped addresses, bracketed as `URL` gives them. */
const PRIVATE_IPV6_RE = /^\[(?:f[cd][0-9a-f]{0,2}:|fe[89ab][0-9a-f]?:|::ffff:)/;

/**
 * Validate a URL string and return a parsed {@link URL}.
 *
 * @throws {Error} if the URL uses a disallowed scheme or targets a
 *                 private / loopback address.
 */
export function assertSafeUrl(input: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error("Invalid URL: " + input);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http(s) URLs are allowed: " + input);
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    BLOCKED_HOSTS.has(host) ||
    host.endsWith(".localhost") ||
    PRIVATE_IPV4_RE.test(host) ||
    PRIVATE_IPV6_RE.test(host)
  ) {
    throw new Error("Private / loopback URLs are not allowed: " + input);
  }

  return parsed;
}
