import type { ExecutionEvent } from "./api.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isSessionId(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

/**
 * Narrow an already-parsed value to an {@link ExecutionEvent}, or return
 * `null` when its shape is wrong. Events come off a network stream and
 * carry agent output, so a frame with the right `type` but a non-string
 * `output` (an object, say) must never reach React, where rendering it as
 * a child throws and blanks the whole UI.
 */
export function toExecutionEvent(value: unknown): ExecutionEvent | null {
  if (!isRecord(value)) return null;
  const sid = value["session_id"];
  if (!isSessionId(sid)) return null;
  const type = value["type"];
  const node_id = value["node_id"];
  switch (type) {
    case "run:start":
      return { type, session_id: sid };
    case "run:complete":
      return isStringArray(value["path"]) ? { type, session_id: sid, path: value["path"] } : null;
    case "node:start":
      return isString(node_id) && isDuration(value["timestamp"])
        ? { type, node_id, session_id: sid, timestamp: value["timestamp"] }
        : null;
    case "node:complete":
      return isString(node_id) && isString(value["output"]) && isDuration(value["duration_ms"])
        ? { type, node_id, session_id: sid, output: value["output"], duration_ms: value["duration_ms"] }
        : null;
    case "node:error":
      return isString(node_id) && isString(value["error"]) && isDuration(value["duration_ms"])
        ? { type, node_id, session_id: sid, error: value["error"], duration_ms: value["duration_ms"] }
        : null;
    default:
      return null;
  }
}

/** Parse one SSE frame's data. Returns `null` for invalid JSON or a malformed event. */
export function parseExecutionEvent(data: string): ExecutionEvent | null {
  try {
    return toExecutionEvent(JSON.parse(data) as unknown);
  } catch {
    return null;
  }
}
