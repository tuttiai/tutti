import { SecretsManager } from "@tuttiai/core";
/** Format a number with commas (e.g. 12345 → "12,345"). */
export function formatNumber(n: number): string {
  return n.toLocaleString("en-US");
}

/** Truncate a string to a max length, appending "..." if cut. */
export function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, max - 3) + "...";
}

/** Longest issue or pull request description, in characters, that is passed on to the model. */
export const MAX_BODY_CHARS = 20_000;

/**
 * Cap a user-written body (issue or pull request description) before it reaches the model.
 *
 * @param body - The body as GitHub returned it.
 * @returns The body, cut at {@link MAX_BODY_CHARS} with a notice when it was longer.
 */
export function capBody(body: string): string {
  if (body.length <= MAX_BODY_CHARS) return body;
  return `${body.slice(0, MAX_BODY_CHARS)}\n\n[Description cut at ${formatNumber(MAX_BODY_CHARS)} of ${formatNumber(body.length)} characters. Open the URL above for the rest.]`;
}

/**
 * Trim a comment or review body to a length, and say so in the text when it was cut.
 *
 * @param text - The body as GitHub returned it.
 * @param max - Longest text kept, in characters.
 * @returns The text, or its first `max` characters followed by a notice naming its full length.
 */
export function trimText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}… [cut at ${formatNumber(max)} of ${formatNumber(text.length)} characters]`;
}

/**
 * The `type` of each error in a GraphQL error response, such as `NOT_FOUND` or `FORBIDDEN`.
 * GitHub returns these with HTTP 200, so they carry no status.
 *
 * @param error - Anything caught from an `octokit.graphql` call.
 * @returns The types, or an empty array for any other failure.
 */
export function graphqlErrorTypes(error: unknown): string[] {
  if (typeof error !== "object" || error === null || !("errors" in error) || !Array.isArray(error.errors)) return [];
  return error.errors.flatMap((e: unknown) =>
    typeof e === "object" && e !== null && "type" in e && typeof e.type === "string" ? [e.type] : [],
  );
}

// The same three signs describeForbidden tells apart, folded into one answer.
function isRateLimit(error: Error): boolean {
  const headers = errorHeaders(error);
  const retryAfter = Number(headers["retry-after"]);
  if (Number.isFinite(retryAfter) && retryAfter > 0) return true;
  return headers["x-ratelimit-remaining"] === "0" || /rate limit|abuse/i.test(error.message);
}

/**
 * Whether GitHub refused the token permission, as opposed to a rate limit or any other failure:
 * a GraphQL error of type `FORBIDDEN`, or a REST 403 that is not a rate limit.
 *
 * @param error - Anything caught from an Octokit call.
 * @returns True for a permission refusal.
 */
export function isPermissionDenied(error: unknown): boolean {
  if (graphqlErrorTypes(error).includes("FORBIDDEN")) return true;
  return error instanceof Error && httpStatus(error) === 403 && !isRateLimit(error);
}

/** The response headers carried by an Octokit error, lower-cased by the HTTP layer. */
function errorHeaders(error: unknown): Record<string, unknown> {
  if (typeof error !== "object" || error === null || !("response" in error)) return {};
  const response = error.response;
  if (typeof response !== "object" || response === null || !("headers" in response)) return {};
  const headers = response.headers;
  return typeof headers === "object" && headers !== null ? { ...headers } : {};
}

function describeForbidden(error: Error, prefix: string, where: string): string {
  const headers = errorHeaders(error);
  const retryAfter = Number(headers["retry-after"]);
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return `${prefix}GitHub secondary rate limit hit${where}.\nWait ${retryAfter} seconds before the next request, and do not retry in a loop.`;
  }
  if (headers["x-ratelimit-remaining"] === "0") {
    const reset = Number(headers["x-ratelimit-reset"]);
    const at = Number.isFinite(reset) ? ` It resets at ${new Date(reset * 1000).toISOString()}.` : "";
    return `${prefix}GitHub rate limit exhausted${where}.${at}\nSet GITHUB_TOKEN for higher limits (5000 req/hr), or wait for the reset.`;
  }
  if (/rate limit|abuse/i.test(error.message)) {
    return `${prefix}GitHub API forbidden${where}: rate limited.\nSet GITHUB_TOKEN for higher limits (5000 req/hr), and wait a minute before retrying.`;
  }
  return `${prefix}GitHub API forbidden${where}: ${error.message}\nThis is a permission problem, not a rate limit: the token lacks access to this resource (check its scopes, repository access and any SSO authorisation).`;
}

/** Extract a detailed error message from an Octokit error, including status code. */
function describeGhErrorMessage(error: unknown, context?: string): string {
  const where = context ? ` for ${context}` : "";
  if (error instanceof Error) {
    const status = (error as { status?: number }).status;
    const statusPrefix = status ? `[${status}] ` : "";

    if (status === 401)
      return `${statusPrefix}GitHub authentication failed${where}.\nCheck that GITHUB_TOKEN is set correctly in your .env file.`;
    if (status === 403) return describeForbidden(error, statusPrefix, where);
    if (status === 429)
      return `${statusPrefix}GitHub rate limit hit${where}.\nWait before retrying, and set GITHUB_TOKEN for higher limits.`;
    if (status === 404)
      return `${statusPrefix}Not found${where}.\nCheck the owner/repo name is correct, or the resource may be private.`;
    if (status === 422)
      return `${statusPrefix}GitHub validation failed${where}: ${error.message}`;

    return `${statusPrefix}GitHub API error${where}: ${error.message}`;
  }
  return String(error);
}

/**
 * Read the HTTP status from an Octokit error without a type assertion.
 *
 * @param error - Anything caught from an Octokit call.
 * @returns The numeric `status`, or `undefined` when there is none.
 */
export function httpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  return typeof error.status === "number" ? error.status : undefined;
}

/**
 * Describe a failure for a tool result. The text is passed through
 * `SecretsManager.redact` so a token or key carried in an upstream error
 * message or request URL never reaches the model.
 */
export function ghErrorMessage(error: unknown, context?: string): string {
  return SecretsManager.redact(describeGhErrorMessage(error, context));
}
