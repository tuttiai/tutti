export class UrlValidationError extends Error {
  public readonly code = "URL_BLOCKED";
  constructor(public readonly url: string, message?: string) {
    super(message ?? `URL blocked: "${url}".`);
    this.name = "UrlValidationError";
  }
}

/**
 * Private, link-local and carrier-grade NAT IPv4 ranges: 10/8, 172.16/12,
 * 192.168/16, 169.254/16 (cloud metadata) and 100.64/10, plus 0/8.
 * Loopback (127/8, localhost) is deliberately not here: this voice exists to
 * drive a browser at the app under test, and its own tests run against a
 * local server. `URL` has already rewritten decimal, octal and hex forms to
 * dotted quads before this runs.
 */
const BLOCKED_IPV4 =
  /^(?:0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

/** IPv6 unique-local (fc00::/7), link-local (fe80::/10), and IPv4-mapped addresses, bracketed as `URL` gives them. */
const BLOCKED_IPV6 = /^\[(?:f[cd][0-9a-f]{0,2}:|fe[89ab][0-9a-f]?:|::ffff:|::\])/;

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
    if (BLOCKED_IPV4.test(host) || BLOCKED_IPV6.test(host)) {
      throw new UrlValidationError(url, "URL not allowed: " + url);
    }
    return url;
  }
}
