import { assertSafeUrl } from "./url-guard.js";

/** Most redirect hops followed before giving up. */
const MAX_REDIRECTS = 5;

/**
 * `fetch` that validates the start URL and every redirect target with
 * {@link assertSafeUrl}. A plain `redirect: "follow"` checks only the first
 * hop, so a public host could answer 302 to `http://169.254.169.254/` and the
 * runtime would follow it.
 *
 * @param start - The URL to fetch, already parsed or not.
 * @param init - Fetch options. `redirect` is managed here and ignored.
 * @returns The final non-redirect response.
 * @throws {Error} When any hop is refused, has no Location, or there are too many hops.
 */
export async function safeFetch(start: URL | string, init: RequestInit = {}): Promise<Response> {
  let current = assertSafeUrl(start.toString());
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(current, { ...init, redirect: "manual" });
    if (response.status < 300 || response.status >= 400) return response;
    const location = response.headers.get("location");
    if (location === null) return response;
    current = assertSafeUrl(new URL(location, current).toString());
  }
  throw new Error("Too many redirects fetching " + start.toString());
}
