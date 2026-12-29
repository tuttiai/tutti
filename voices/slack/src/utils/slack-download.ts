import { SecretsManager } from "@tuttiai/core";

/** The `fetch` the voice downloads with. Defaults to the global one; tests pass a fake. */
export type SlackFetch = typeof fetch;

/** Outcome of a download: the bytes and type, or a message that says how to fix it. */
export type DownloadResult =
  | { ok: true; bytes: Uint8Array; contentType: string }
  | { ok: false; message: string };

/** What a download needs: the bot token, the `fetch`, and the byte cap. */
export interface DownloadContext {
  readonly token: string;
  readonly fetch: SlackFetch;
  readonly maxBytes: number;
}

/** Redirects followed before giving up. Slack answers a file URL with at most one. */
const MAX_REDIRECTS = 3;

const TIMEOUT_MS = 30_000;

const fail = (message: string): DownloadResult => ({ ok: false, message });

/**
 * Whether a URL is one the bot token may be sent to: https on slack.com or a subdomain, or on
 * slack-edge.com, where Slack serves files. Anything else, including a lookalike such as
 * `files.slack.com.evil.example`, is refused, because the token is a credential.
 */
export function isSlackFileUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "") return false;
  const host = url.hostname.toLowerCase();
  return host === "slack.com" || host.endsWith(".slack.com") || host.endsWith(".slack-edge.com");
}

/** Read a body into memory, stopping the moment it passes `maxBytes`. */
async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array | undefined> {
  const reader = response.body?.getReader();
  if (reader === undefined) return undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** A refusal for a non-success status, with what to do about it. */
function statusFailure(response: Response): DownloadResult {
  const { status } = response;
  if (status === 401 || status === 403) {
    return fail(`Slack refused the download (${String(status)}). Add the files:read scope to the bot, reinstall the app, and make sure the bot is in the channel the file was shared in.`);
  }
  if (status === 404) return fail("Slack has no file at that address (404). The file was deleted; ask the user to share it again.");
  if (status === 429) {
    const wait = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
    const when = Number.isFinite(wait) && wait >= 0 ? `Retry-After is ${String(wait)} seconds. Do not retry before then.` : "Slack did not report Retry-After. Wait at least 60 seconds before retrying.";
    return fail(`Slack rate limit exceeded while downloading the file.\n${when}`);
  }
  return fail(`Slack answered the download with status ${String(status)}. Try again shortly.`);
}

/**
 * Download a Slack file with the bot token.
 *
 * Redirects are followed by hand and only to {@link isSlackFileUrl} hosts, so the token never
 * leaves Slack. The body is read as a stream and abandoned the moment it passes `maxBytes`,
 * whatever `files.info` or Content-Length claimed. The result never names the token.
 */
export async function downloadSlackFile(start: string, ctx: DownloadContext): Promise<DownloadResult> {
  let url = start;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (!isSlackFileUrl(url)) {
        return fail("Refused to download: the file is not hosted by Slack (it is an external file, or the link points elsewhere), and the bot token is never sent to another host. Ask the user to attach it directly.");
      }
      const response = await ctx.fetch(url, {
        headers: { Authorization: `Bearer ${ctx.token}` },
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (location === null) return fail("Slack redirected the download without saying where. Try again shortly.");
        url = new URL(location, url).toString();
        continue;
      }
      if (!response.ok) return statusFailure(response);
      const length = Number.parseInt(response.headers.get("content-length") ?? "", 10);
      if (Number.isFinite(length) && length > ctx.maxBytes) return fail(overCap(ctx.maxBytes));
      const bytes = await readCapped(response, ctx.maxBytes);
      if (bytes === undefined) return fail(overCap(ctx.maxBytes));
      return { ok: true, bytes, contentType: response.headers.get("content-type") ?? "" };
    }
    return fail("Slack redirected the download too many times. Try again shortly.");
  } catch (error) {
    const reason = error instanceof Error ? error.message : "the connection failed";
    return fail(SecretsManager.redact(`The download did not complete: ${reason.slice(0, 120)}. Try again shortly.`));
  }
}

/** The message for a file over the cap, wherever the cap was noticed. */
export function overCap(maxBytes: number): string {
  return `The file is over this voice's ${String(maxBytes)} byte download limit, so it was not downloaded. Raise max_file_bytes (at most 25 MiB) or ask for a smaller file.`;
}
