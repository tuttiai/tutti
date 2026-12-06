/**
 * SSRF guard for remote fetches. Rejects URLs that would read local,
 * loopback, private-range, or link-local addresses, or use schemes other
 * than http/https.
 *
 * NOTE: hostname-based blocks are best-effort — a fully SSRF-safe fetch
 * resolves DNS first. Callers should still run this before any network I/O.
 */
export class UrlValidationError extends Error {
  public readonly code = "URL_VALIDATION_FAILED";
  constructor(public readonly url: string, reason: string) {
    super("Refusing to fetch " + url + ": " + reason);
    this.name = "UrlValidationError";
  }
}

const BLOCKED_HOSTS = new Set([
  "localhost",
  "0.0.0.0",
  "::1",
  "[::]",
  "[::1]",
  // Cloud metadata names. They resolve to 169.254.169.254 inside the cloud, which the IP checks cannot see.
  "metadata.google.internal",
  "metadata.goog",
]);

// IPv4 loopback (127/8), unspecified (0/8), private (10/8, 172.16/12, 192.168/16),
// link-local (169.254/16) and carrier-grade NAT (100.64/10), 192.0.0/24, 198.18/15 and 224/4 upwards. `URL` has already
// rewritten decimal, octal and hex forms to dotted quads.
const PRIVATE_IPV4_RE =
  /^(?:127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|192\.0\.0\.|198\.1[89]\.|(?:22[4-9]|2[3-5]\d)\.)/;

// IPv6 unique-local (fc00::/7), link-local (fe80::/10) and IPv4-mapped, bracketed as `URL` gives them.
const PRIVATE_IPV6_RE = /^\[(?:f[cd][0-9a-f]{0,2}:|fe[89ab][0-9a-f]?:|ff[0-9a-f]{2}:|100::|::ffff:)/;

/**
 * Expand a bracketed IPv6 host, as `URL` serialises it, into its eight 16-bit
 * groups. Returns null for anything that is not one.
 */
function ipv6Groups(host: string): number[] | null {
  if (!host.startsWith("[") || !host.endsWith("]")) return null;
  const halves = host.slice(1, -1).split("::");
  if (halves.length > 2) return null;
  const parse = (part: string | undefined): number[] =>
    part === undefined || part === "" ? [] : part.split(":").map((group) => parseInt(group, 16));
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || head.length + fill + tail.length !== 8) return null;
  const groups = [...head, ...new Array<number>(fill).fill(0), ...tail];
  return groups.some((group) => Number.isNaN(group)) ? null : groups;
}

/**
 * True for IPv6 forms that carry or tunnel an IPv4 address, which the plain
 * prefix checks miss: IPv4-compatible (`::/96`) and NAT64 (`64:ff9b::/96`) and
 * 6to4 (`2002::/16`), whose embedded IPv4 address is checked, plus local-use
 * NAT64 (`64:ff9b:1::/48`), Teredo (`2001::/32`) and deprecated site-local
 * (`fec0::/10`), which are refused outright.
 *
 * @param host - Lower-cased hostname as `URL` gives it.
 * @param isBlockedV4 - Tests a dotted quad against the IPv4 block list.
 */
function embedsBlockedIpv4(host: string, isBlockedV4: (v4: string) => boolean): boolean {
  const groups = ipv6Groups(host);
  if (groups === null) return false;
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, x = 0, y = 0] = groups;
  const quad = (hi: number, lo: number): string => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (a === 0x2001 && b === 0) return true;
  if (a >= 0xfec0 && a <= 0xfeff) return true;
  if (a === 0x2002) return isBlockedV4(quad(b, c));
  if (a === 0x64 && b === 0xff9b && c === 1) return true;
  const zeroTail = c === 0 && d === 0 && e === 0 && f === 0;
  const nat64 = a === 0x64 && b === 0xff9b;
  const compatible = a === 0 && b === 0;
  if (zeroTail && (nat64 || compatible)) return isBlockedV4(quad(x, y));
  return false;
}

/** Options accepted by {@link assertSafeUrl}. */
export interface SafeUrlOptions {
  /**
   * Skip the loopback / private-range / link-local host checks.
   *
   * Scheme and parse validation still run: `file:`, `gopher:` and a
   * malformed URL are refused either way. Only the host policy is relaxed,
   * which is the whole of what this flag is named for.
   *
   * @default false
   */
  allow_private?: boolean;
}

export function assertSafeUrl(
  input: string,
  options: SafeUrlOptions = {},
): URL {
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new UrlValidationError(input, "invalid URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UrlValidationError(input, "only http(s) URLs are allowed");
  }

  // Scheme is checked above and always enforced; only the host policy below
  // is what an opt-out relaxes.
  if (options.allow_private === true) {
    return parsed;
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".localhost")) {
    throw new UrlValidationError(input, "loopback host not allowed");
  }
  if (PRIVATE_IPV4_RE.test(host) ||
    PRIVATE_IPV6_RE.test(host) ||
    embedsBlockedIpv4(host, (v4) => PRIVATE_IPV4_RE.test(v4))) {
    throw new UrlValidationError(input, "private IP range not allowed");
  }

  return parsed;
}
