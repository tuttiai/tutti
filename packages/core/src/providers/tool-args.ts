/**
 * Parse a tool call's JSON arguments as a provider sent them.
 *
 * A reply cut off at the output limit leaves the arguments half written. An
 * empty input is returned for those, so the tool's own schema check reports
 * the missing fields to the model, in the way the OpenRouter provider already
 * does, instead of a `SyntaxError` ending the whole run.
 *
 * @param args - The raw arguments string. Empty means no arguments.
 * @returns The parsed arguments, or `{}` when empty or not valid JSON.
 */
export function parseToolArgs(args: string | undefined): unknown {
  if (!args) return {};
  try {
    const parsed: unknown = JSON.parse(args);
    return parsed;
  } catch {
    return {};
  }
}
