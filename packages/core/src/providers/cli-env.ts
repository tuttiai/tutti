import { SecretsManager } from "../secrets.js";

/**
 * The variables every CLI provider may inherit from the server's own
 * environment: enough to find binaries, keep the locale, and reach the network
 * through a proxy or a private CA. Exact names only: a prefix such as `LC_*`
 * would mean walking every variable the server holds.
 *
 * `NODE_OPTIONS` is left behind because `--require` injects code into the
 * child, and `NODE_ENV` because no CLI has a use for it. Each provider adds
 * its own login variables on top, and nothing else.
 */
export const BASE_INHERITED = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "TMPDIR", "TMP", "TEMP", "TERM",
  "LANG", "LANGUAGE", "TZ", "LC_ALL", "LC_CTYPE", "LC_MESSAGES", "LC_NUMERIC",
  "LC_TIME", "LC_COLLATE", "LC_MONETARY",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "no_proxy",
  "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR",
] as const;

/**
 * Build the environment for one CLI run: the allowlisted variables of this
 * process, read through `SecretsManager`, then `extra` on top. A variable that
 * is not set is left out rather than set empty.
 *
 * @param names - The variables this CLI may inherit.
 * @param extra - Variables for this run. They win over inherited ones and may add names not on the list.
 * @returns A fresh environment object, never `process.env` itself.
 */
export function buildCliEnv(
  names: readonly string[],
  extra: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const inherited = names.flatMap<[string, string]>((key) => {
    const value = SecretsManager.optional(key);
    return value === undefined ? [] : [[key, value]];
  });
  return { ...Object.fromEntries(inherited), ...extra };
}
