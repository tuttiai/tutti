import { logger } from "../logger.js";

/** Longest tool-argument string accepted, in characters. A model that streams more is runaway or hostile. */
export const MAX_TOOL_ARGS_CHARS = 1_000_000;

/**
 * Add a streamed fragment to a tool call's argument string, stopping once the
 * string is past {@link MAX_TOOL_ARGS_CHARS} so a runaway stream cannot grow
 * without bound. {@link parseToolArgs} rejects the oversized result.
 *
 * @param current - The arguments gathered so far.
 * @param fragment - The next piece from the stream.
 * @returns The extended string, or `current` when it is already over the limit.
 */
export function appendToolArgs(current: string, fragment: string): string {
  return current.length > MAX_TOOL_ARGS_CHARS ? current : current + fragment;
}

/**
 * Parse a tool call's JSON arguments as a provider sent them.
 *
 * A reply cut off at the output limit leaves the arguments half written, and
 * a model can also send valid JSON that is not an object (`null`, `[1]`,
 * `"x"`, `5`) or a string far past any sensible size. An empty input is
 * returned for all of those, so the tool's own schema check reports the
 * missing fields to the model instead of a `SyntaxError` or a `TypeError` on
 * `null` ending the whole run.
 *
 * @param args - The raw arguments string. Empty means no arguments.
 * @returns The parsed arguments object, or `{}` when empty, oversized, not valid JSON or not an object.
 */
export function parseToolArgs(args: string | undefined): unknown {
  if (!args) return {};
  if (args.length > MAX_TOOL_ARGS_CHARS) {
    logger.warn({ length: args.length }, "Tool arguments exceed the size limit; passing none");
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(args);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed;
    logger.warn("Tool arguments were not a JSON object; passing none");
    return {};
  } catch {
    return {};
  }
}
