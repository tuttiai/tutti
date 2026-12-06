/** Notion refuses a URL longer than this in a link, image or bookmark. */
const URL_LIMIT = 2_000;

/** Host names that always mean this machine or its network. */
const BLOCKED_HOSTS = new Set([
  "localhost",
  "0.0.0.0",
  "[::]",
  "[::1]",
  // Cloud metadata names resolve to 169.254.169.254 inside the cloud, which the IP checks cannot see.
  "metadata.google.internal",
  "metadata.goog",
]);

/**
 * IPv4 loopback, unspecified, private, link-local and carrier-grade NAT ranges:
 * 127/8, 0/8, 10/8, 172.16/12, 192.168/16, 169.254/16 and 100.64/10, plus the reserved 192.0.0/24, benchmarking 198.18/15 and
 * multicast and reserved 224/4 and above.
 */
const PRIVATE_IPV4 = /^(?:127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|192\.0\.0\.|198\.1[89]\.|(?:22[4-9]|2[3-5]\d)\.)/;

/** IPv6 unique-local (fc00::/7), link-local (fe80::/10) and IPv4-mapped addresses, bracketed as `URL` gives them. */
const PRIVATE_IPV6 = /^\[(?:f[cd][0-9a-f]{0,2}:|fe[89ab][0-9a-f]?:|ff[0-9a-f]{2}:|100::|::ffff:)/;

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
 * True for IPv6 forms that carry or tunnel a private IPv4 address, which the plain prefix check
 * misses: IPv4-compatible (`::/96`), NAT64 (`64:ff9b::/96`) and 6to4 (`2002::/16`), plus local-use
 * NAT64, Teredo (`2001::/32`) and deprecated site-local (`fec0::/10`), which are refused outright.
 */
function embedsPrivateIpv4(host: string): boolean {
  const groups = ipv6Groups(host);
  if (groups === null) return false;
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, x = 0, y = 0] = groups;
  const quad = (hi: number, lo: number): string => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (a === 0x2001 && b === 0) return true;
  if (a >= 0xfec0 && a <= 0xfeff) return true;
  if (a === 0x2002) return PRIVATE_IPV4.test(quad(b, c));
  if (a === 0x64 && b === 0xff9b && c === 1) return true;
  const zeroTail = c === 0 && d === 0 && e === 0 && f === 0;
  if (zeroTail && ((a === 0x64 && b === 0xff9b) || (a === 0 && b === 0))) return PRIVATE_IPV4.test(quad(x, y));
  return false;
}

/** Whether a host, as `URL.hostname` gives it, names a loopback or private address. */
function isPrivateHost(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (BLOCKED_HOSTS.has(name) || name.endsWith(".localhost")) return true;
  return PRIVATE_IPV4.test(name) || PRIVATE_IPV6.test(name) || embedsPrivateIpv4(name);
}

/**
 * The URL if it is safe to hand Notion, or `undefined`.
 *
 * Safe means it parses, uses `https:` (or `http:` when `allowHttp` is set), carries no
 * credentials, is no longer than Notion takes, and does not name a loopback or private host.
 * Notion fetches image and bookmark URLs from its own servers, so the host check keeps an agent
 * from pointing it at an internal address. The check is on the name as written; it does not
 * resolve DNS.
 *
 * @param text - The candidate URL.
 * @param allowHttp - Whether plain `http:` is accepted too, as it is for links.
 * @returns The URL as written, or `undefined` when it is refused.
 *
 * @example
 * safeUrl("https://example.com/a.png", false); // "https://example.com/a.png"
 * safeUrl("https://127.0.0.1/a.png", false); // undefined
 */
export function safeUrl(text: string, allowHttp: boolean): string | undefined {
  if (text.length > URL_LIMIT) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    return undefined;
  }
  const schemeOk = parsed.protocol === "https:" || (allowHttp && parsed.protocol === "http:");
  if (!schemeOk || parsed.username !== "" || parsed.password !== "") return undefined;
  return isPrivateHost(parsed.hostname) ? undefined : text;
}
