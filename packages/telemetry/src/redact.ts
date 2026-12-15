import type { TuttiSpan, TuttiSpanAttributes, TuttiSpanError } from "./types.js";

/**
 * Longest string attribute value an exporter will send or write. Longer
 * values are cut and say how much was dropped, in the spirit of the
 * OpenTelemetry `OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT`, which has no default
 * and so leaves a 5 MB tool result going to the collector verbatim.
 */
export const MAX_ATTRIBUTE_LENGTH = 4096;
/** Longest stack trace an exporter will send or write. */
export const MAX_STACK_LENGTH = 8192;

const MAX_DEPTH = 6;
const MAX_ENTRIES = 50;
const REDACTED = "[REDACTED]";

/**
 * Key shapes whose value is a credential. Matched only against keys inside
 * nested objects (tool inputs and outputs, header maps), never against span
 * attribute names, so `total_tokens` is untouched.
 */
const SENSITIVE_KEY =
  /authorization|cookie|api[-_]?key|apikey|secret|passw(?:or)?d|credential|private[-_]?key|(?:access|refresh|auth|id|bearer|session)[-_]?token|^token$/i;

/**
 * Value shapes that look like a credential wherever they appear. This
 * mirrors `SecretsManager.redact` in `@tuttiai/core`, which this package
 * cannot import (core depends on telemetry), plus Basic auth and URL
 * userinfo. Keep the two lists in step.
 */
const SECRET_PATTERNS: readonly RegExp[] = [
  /sk-ant-[a-zA-Z0-9-_]{20,}/g,
  /sk-(?:proj|svcacct|admin)-[a-zA-Z0-9_-]{20,}/g,
  /sk-[a-zA-Z0-9]{20,}/g,
  /gh[pousr]_[a-zA-Z0-9]{36,}/g,
  /ghs_[0-9]{1,20}_[a-zA-Z0-9_.-]{30,}(?<!\.)/g,
  /ghs_(?=[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-])[a-zA-Z0-9_.-]{36,}(?<!\.)/g,
  /github_pat_[a-zA-Z0-9_]{22,}/g,
  /\b(?:sk|rk)_(?:live|test)_[a-zA-Z0-9]{16,}/g,
  /xox[abprs]-[a-zA-Z0-9-]{10,}/g,
  /xapp-[a-zA-Z0-9-]{10,}/g,
  /(?<![0-9])[0-9]{8,10}:[a-zA-Z0-9_-]{35}(?![a-zA-Z0-9_-])/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /AIza[a-zA-Z0-9-_]{35}/g,
  /\b(?:Bearer|Basic) [a-zA-Z0-9\-._~+/]{8,}=*/gi,
  /(?<=:\/\/)[^\s/:@]+:[^\s/@]+(?=@)/g,
];

/** Replace anything in `text` that looks like a credential with `[REDACTED]`. */
export function redactText(text: string): string {
  let result = text;
  for (const pattern of SECRET_PATTERNS) result = result.replace(pattern, REDACTED);
  return result;
}

/** Cut `text` to `max` characters, saying how many were dropped. */
export function truncate(text: string, max: number = MAX_ATTRIBUTE_LENGTH): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}...[truncated ${String(text.length - max)} chars]`;
}

/** Redact then cap one string. Redaction runs first so a cut cannot split a key into an unmatched stub. */
export function cleanString(text: string, max: number = MAX_ATTRIBUTE_LENGTH): string {
  return truncate(redactText(text), max);
}

/**
 * Return a bounded, redacted, JSON-safe copy of `value`: credentials in
 * strings and under credential-named keys are replaced, long strings are
 * cut, and depth, breadth and cycles are limited.
 */
export function sanitiseValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (typeof value === "string") return cleanString(value);
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (seen.has(value)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[Truncated: too deep]";
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.slice(0, MAX_ENTRIES).map((v) => sanitiseValue(v, depth + 1, seen));
    }
    return Object.fromEntries(
      Object.entries(value)
        .slice(0, MAX_ENTRIES)
        .map(([k, v]) => {
          const hide = SENSITIVE_KEY.test(k) && typeof v !== "number" && typeof v !== "boolean";
          return [k, hide ? REDACTED : sanitiseValue(v, depth + 1, seen)];
        }),
    );
  } finally {
    seen.delete(value);
  }
}

function sanitiseError(error: TuttiSpanError): TuttiSpanError {
  return {
    message: cleanString(error.message),
    ...(error.stack !== undefined ? { stack: cleanString(error.stack, MAX_STACK_LENGTH) } : {}),
  };
}

/**
 * Copy of `span` that is safe to hand to an exporter: every attribute,
 * the error message and the stack pass through {@link sanitiseValue}. The
 * span held by the tracer is left as it is.
 */
export function sanitiseSpan(span: TuttiSpan): TuttiSpan {
  // Each value is rebuilt from the same key, so the shape is unchanged.
  const attributes = Object.fromEntries(
    Object.entries(span.attributes).map(([k, v]) => [k, sanitiseValue(v)]),
  ) as TuttiSpanAttributes;
  return {
    ...span,
    attributes,
    ...(span.error !== undefined ? { error: sanitiseError(span.error) } : {}),
  };
}
