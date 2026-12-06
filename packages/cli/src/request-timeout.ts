/** How long a one-shot request to a Tutti server may take before it is aborted. */
export const SERVER_REQUEST_TIMEOUT_MS = 30_000;

/**
 * A fresh abort signal for one server request.
 *
 * @returns A signal that aborts after {@link SERVER_REQUEST_TIMEOUT_MS}. Not
 *   for streaming requests such as `traces tail`, which stay open on purpose.
 */
export function serverRequestSignal(): AbortSignal {
  return AbortSignal.timeout(SERVER_REQUEST_TIMEOUT_MS);
}
