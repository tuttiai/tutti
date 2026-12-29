/**
 * Opens a URL in the default browser without a shell where the platform
 * allows it, and only for a URL that cannot carry shell syntax.
 */

import { execFile } from "node:child_process";

const HOSTNAME_PATTERN = /^[A-Za-z0-9.-]+$|^\[[0-9A-Fa-f:]+\]$/;
const SAFE_PATH_PATTERN = /^\/[A-Za-z0-9/._~-]*$/;

/**
 * Check that a URL is a plain `http://host[:port]/path` link with no
 * credentials, query, fragment or characters cmd.exe or a shell would read.
 *
 * @param raw - The candidate URL.
 * @returns `true` when it is safe to hand to the operating system opener.
 */
export function isSafeBrowserUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  return (
    url.protocol === "http:" &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === "" &&
    HOSTNAME_PATTERN.test(url.hostname) &&
    SAFE_PATH_PATTERN.test(url.pathname) &&
    raw === url.href
  );
}

/**
 * Open `url` in the default browser. Best-effort: failure to open (headless
 * CI, no opener installed) is ignored.
 *
 * @param url - A link that passes {@link isSafeBrowserUrl}; anything else is
 *   not opened.
 * @returns `true` when an opener was started, `false` when the URL was refused.
 */
export function openBrowser(url: string): boolean {
  if (!isSafeBrowserUrl(url)) return false;
  const ignore = (): void => undefined;
  if (process.platform === "win32") {
    // `start` is a cmd.exe builtin, so the URL goes through cmd's parser.
    // The validation above is what makes that safe: no `&`, `^`, `%`, quote
    // or space can get this far.
    execFile("cmd.exe", ["/c", "start", "", url], ignore);
    return true;
  }
  execFile(process.platform === "darwin" ? "open" : "xdg-open", [url], ignore);
  return true;
}
