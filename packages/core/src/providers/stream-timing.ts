import type { TuttiSpanAttributes } from "@tuttiai/telemetry";
import type { StreamChunk } from "@tuttiai/types";

/**
 * The latency fields a timed stream reports, in whole milliseconds from
 * the moment the provider request was issued. Derived from the LLM span
 * attributes so the two can never drift apart.
 */
export type StreamTiming = Pick<
  TuttiSpanAttributes,
  "time_to_first_chunk_ms" | "time_to_first_token_ms"
>;

/** Receives each timing as soon as it is known, at most once per field. */
export type StreamTimingSink = (timing: StreamTiming) => void;

/** A monotonic clock in milliseconds, such as `performance.now`. */
export type MonotonicClock = () => number;

const monotonicNow: MonotonicClock = () => performance.now();

/** True for the first chunk a user would see: non-empty text. */
function isToken(chunk: StreamChunk): boolean {
  return chunk.type === "text" && typeof chunk.text === "string" && chunk.text !== "";
}

/** Wrap one provider iterator, reporting the first chunk and first token. */
function timedIterator(
  source: AsyncIterator<StreamChunk>,
  onTiming: StreamTimingSink,
  now: MonotonicClock,
): AsyncIterator<StreamChunk> {
  const start = now();
  let chunkSeen = false;
  let tokenSeen = false;
  const record = (chunk: StreamChunk): void => {
    const timing: StreamTiming = {};
    const elapsed = Math.max(0, Math.round(now() - start));
    if (!chunkSeen) timing.time_to_first_chunk_ms = elapsed;
    if (!tokenSeen && isToken(chunk)) timing.time_to_first_token_ms = elapsed;
    chunkSeen = true;
    tokenSeen ||= timing.time_to_first_token_ms !== undefined;
    if (Object.keys(timing).length > 0) onTiming(timing);
  };
  return {
    next: async (): Promise<IteratorResult<StreamChunk>> => {
      const result = await source.next();
      if (result.done !== true) record(result.value);
      return result;
    },
    return: async (value?: unknown): Promise<IteratorResult<StreamChunk>> =>
      source.return !== undefined ? source.return(value) : { done: true, value: undefined },
    throw: async (err?: unknown): Promise<IteratorResult<StreamChunk>> => {
      if (source.throw !== undefined) return source.throw(err);
      throw err;
    },
  };
}

/**
 * Wrap a provider stream so it reports time to first chunk and time to
 * first token, measured from the moment iteration starts (when the
 * provider issues its request) on a monotonic clock.
 *
 * - First chunk: the first {@link StreamChunk} of any type.
 * - First token: the first `text` chunk with non-empty text. A stream that
 *   carries no text never reports it.
 *
 * Each value is passed to `onTiming` as soon as it is known, so a stream
 * that fails after its first chunk keeps what it reported, and one that
 * fails before it reports nothing. Chunks, errors, `return()` and
 * `throw()` pass through unchanged, so an abort or an early `break` still
 * cancels the underlying request. Each iteration starts its own clock.
 *
 * @param source - The provider's stream.
 * @param onTiming - Receives the timings, in whole non-negative milliseconds.
 * @param now - Clock to measure with; defaults to `performance.now`.
 * @returns A stream yielding exactly what `source` yields.
 */
export function timeStream(
  source: AsyncIterable<StreamChunk>,
  onTiming: StreamTimingSink,
  now: MonotonicClock = monotonicNow,
): AsyncIterable<StreamChunk> {
  return {
    [Symbol.asyncIterator]: (): AsyncIterator<StreamChunk> =>
      timedIterator(source[Symbol.asyncIterator](), onTiming, now),
  };
}
