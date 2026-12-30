import type { Result } from "./format.js";

/** The bounds of a read, as the normalised UTC timestamps that go into the filter. */
export interface Window {
  readonly from: string;
  readonly to: string;
}

const HOUR_MS = 3_600_000;

/**
 * Why a filter is refused (a comment, unbalanced parentheses or quotes), or undefined when it is fine.
 *
 * The voice builds `timestamp >= "<from>" AND timestamp < "<to>" AND (<filter>)` with the filter on its own lines. A `--` outside a string starts a comment in Logging, which would hide what follows from the voice's own count, so it is refused.
 * The window comes first so that nothing the filter says can comment it out. A filter such
 * as `a) OR (b` would close the group early and step out of the window, so a parenthesis outside
 * a double-quoted string must always have a partner, and a quote must close. Inside a string a
 * backslash escapes the next character. Outside one a backslash counts for nothing, so an escaped
 * parenthesis is still counted: that errs towards refusing.
 *
 * @param filter - The filter text.
 * @returns A phrase naming the problem, or undefined.
 */
export function balanceProblem(filter: string): string | undefined {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < filter.length; i += 1) {
    const char = filter.charAt(i);
    if (inString) {
      if (char === "\\") i += 1;
      else if (char === '"') inString = false;
    } else if (char === "-" && filter.charAt(i + 1) === "-") {
      return "a -- comment is not allowed in a filter";
    } else if (char === '"') {
      inString = true;
    } else if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth < 0) return "a closing parenthesis has no opening one";
    }
  }
  if (inString) return "a double quote is never closed";
  return depth === 0 ? undefined : "an opening parenthesis is never closed";
}

/**
 * The filter wrapped in the time window.
 *
 * @param filter - The caller's filter, already checked by {@link balanceProblem}.
 * @param window - The normalised window.
 * @returns The filter Cloud Logging receives.
 */
export function composeFilter(filter: string, window: Window): string {
  return `timestamp >= "${window.from}" AND timestamp < "${window.to}" AND (\n${filter}\n)`;
}

/**
 * Check a window and normalise it. The timestamps that go into the filter are re-printed from the
 * parsed dates, so nothing the caller typed reaches the filter except the digits of a date.
 *
 * @param range - The `from` and `to` the caller gave, ISO 8601.
 * @param maxHours - The longest window allowed.
 * @returns The normalised window, or the sentence for a refusal.
 */
export function checkWindow(range: { readonly from: string; readonly to: string }, maxHours: number): Result<Window> {
  const from = new Date(range.from);
  const to = new Date(range.to);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return { ok: false, message: "from and to must be ISO 8601 date-times such as 2026-12-30T08:00:00Z." };
  }
  if (from.getTime() >= to.getTime()) return { ok: false, message: "from must be earlier than to. Swap them, or widen the window." };
  const hours = (to.getTime() - from.getTime()) / HOUR_MS;
  if (hours > maxHours) {
    return { ok: false, message: `The window is ${hours.toFixed(1)} hours long and this voice reads at most ${String(maxHours)} hours at a time. Ask for a shorter window, or several.` };
  }
  return { ok: true, data: { from: from.toISOString(), to: to.toISOString() } };
}
