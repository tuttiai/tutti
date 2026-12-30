import { clean, cleanUrl, flat, when } from "./text.js";
import type { LogEntry } from "./schemas.js";

/** The most characters of one entry's payload. */
const PAYLOAD_LIMIT = 800;
/** The most resource labels shown, and the most characters of each value. */
const LABEL_COUNT = 6;
const LABEL_LIMIT = 60;

/** The log id: the part of `logName` after `/logs/`, URL-decoded. */
function logId(logName: string | undefined): string {
  if (logName === undefined) return "?";
  const at = logName.indexOf("/logs/");
  const raw = at === -1 ? logName : logName.slice(at + "/logs/".length);
  try {
    return clean(decodeURIComponent(raw), 100);
  } catch {
    return clean(raw, 100);
  }
}

/** `type{key=value,...}`, the first few labels in the order Google sent them. */
function resourceText(resource: LogEntry["resource"]): string {
  if (resource === undefined) return "?";
  const labels = Object.entries(resource.labels ?? {}).slice(0, LABEL_COUNT);
  const shown = labels.map(([key, value]) => `${clean(key, 30)}=${clean(typeof value === "string" ? value : "", LABEL_LIMIT)}`);
  return `${clean(resource.type ?? "?", 60)}{${shown.join(",")}}`;
}

/** `METHOD status url ip "user agent"`, with the query string left off the URL. */
function httpText(request: NonNullable<LogEntry["httpRequest"]>): string {
  const parts = [
    clean(request.requestMethod ?? "?", 10),
    request.status === undefined ? "?" : String(request.status),
    cleanUrl(request.requestUrl ?? "?", 200),
    clean(request.remoteIp ?? "?", 45),
    JSON.stringify(clean(request.userAgent ?? "?", 120)),
  ];
  return parts.join(" ");
}

/** The payload as compact JSON, cut. */
function payloadText(entry: LogEntry): string {
  const payload = entry.jsonPayload ?? entry.protoPayload ?? entry.textPayload;
  if (payload === undefined) return "";
  const json = JSON.stringify(payload);
  return flat(json ?? "", PAYLOAD_LIMIT);
}

/**
 * One entry as one line: time, severity, log id, resource, the HTTP request when there is one,
 * and the payload last, so the free text cannot be mistaken for a field.
 *
 * @param entry - The entry Google sent.
 * @returns The line.
 */
export function entryLine(entry: LogEntry): string {
  const fields = [when(entry.timestamp), clean(entry.severity ?? "DEFAULT", 12), logId(entry.logName), resourceText(entry.resource)];
  if (entry.httpRequest !== undefined) fields.push(`http ${httpText(entry.httpRequest)}`);
  const payload = payloadText(entry);
  if (payload !== "") fields.push(`payload ${payload}`);
  return fields.join(" | ");
}
