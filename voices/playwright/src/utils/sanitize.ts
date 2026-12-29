export class UrlValidationError extends Error {
  public readonly code = "URL_BLOCKED";
  constructor(public readonly url: string, message?: string) {
    super(message ?? `URL blocked: "${url}".`);
    this.name = "UrlValidationError";
  }
}

/**
 * Private, link-local and carrier-grade NAT IPv4 ranges: 10/8, 172.16/12,
 * 192.168/16, 169.254/16 (cloud metadata) and 100.64/10, plus 0/8, 192.0.0/24, 198.18/15 and 224/4 upwards (multicast, reserved, broadcast).
 * Loopback (127/8, localhost) is deliberately not here: this voice exists to
 * drive a browser at the app under test, and its own tests run against a
 * local server. `URL` has already rewritten decimal, octal and hex forms to
 * dotted quads before this runs.
 */
const BLOCKED_IPV4 =
  /^(?:0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|192\.0\.0\.|198\.1[89]\.|(?:22[4-9]|2[3-5]\d)\.)/;

/** Cloud metadata names. They resolve to 169.254.169.254 inside the cloud, which the IP checks cannot see. */
const METADATA_HOSTS = new Set(["metadata.google.internal", "metadata.goog"]);

/** IPv6 unique-local (fc00::/7), link-local (fe80::/10), and IPv4-mapped addresses, bracketed as `URL` gives them. */
const BLOCKED_IPV6 = /^\[(?:f[cd][0-9a-f]{0,2}:|fe[89ab][0-9a-f]?:|ff[0-9a-f]{2}:|100::|::ffff:|::\])/;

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

/** Loopback is allowed here, so only the IPv4-compatible form of `::1` is exempt from the `0/8` block. */
const isBlockedEmbeddedV4 = (v4: string): boolean => v4 !== "0.0.0.1" && BLOCKED_IPV4.test(v4);

export class UrlSanitizer {
  static validate(url: string): string {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new UrlValidationError(url, "URL not allowed: " + url);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new UrlValidationError(url, "URL must use http:// or https:// protocol");
    }
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (METADATA_HOSTS.has(host) || BLOCKED_IPV4.test(host) || BLOCKED_IPV6.test(host) || embedsBlockedIpv4(host, isBlockedEmbeddedV4)) {
      throw new UrlValidationError(url, "URL not allowed: " + url);
    }
    return url;
  }
}
