import { clean, cleanUrl, when } from "./text.js";
import { BreadcrumbsDataSchema, ExceptionDataSchema, RequestDataSchema, type SentryEvent, type SentryFrame } from "./schemas.js";

/** Most in-app frames shown. */
export const MAX_FRAMES = 15;
/** Most breadcrumbs shown. */
export const MAX_BREADCRUMBS = 8;
/** Most tags shown by `get_event`. */
export const MAX_EVENT_TAGS = 15;

const VALUE_LIMIT = 500;
const BREADCRUMB_LIMIT = 200;

/** `file:line in function` for one frame. */
function frameLine(frame: SentryFrame): string {
  const file = clean(frame.filename ?? frame.absPath ?? frame.module ?? "?", 100);
  const line = typeof frame.lineNo === "number" ? `:${String(frame.lineNo)}` : "";
  const fn = clean(frame.function ?? "?", 80);
  return `${file}${line} in ${fn}`;
}

/** The source line of a frame at its own line number, if Sentry sent context. */
function sourceLine(frame: SentryFrame): string | undefined {
  if (typeof frame.lineNo !== "number") return undefined;
  const hit = frame.context?.find((pair) => pair[0] === frame.lineNo);
  const text = hit === undefined ? "" : clean(hit[1], BREADCRUMB_LIMIT);
  return text === "" ? undefined : text;
}

/**
 * The exception of an event: type and value, then only the frames Sentry marks in-app,
 * innermost first, and the source line of the innermost. Library frames are left out on
 * purpose: they are most of a stack, and the agent never needs them to find the fault.
 *
 * @param event - The full event.
 * @returns Lines, or one line saying there is no exception.
 */
export function exceptionLines(event: SentryEvent): string[] {
  const entry = event.entries?.find((candidate) => candidate.type === "exception");
  const parsed = ExceptionDataSchema.safeParse(entry?.data);
  const values = parsed.success ? parsed.data.values : [];
  // Chained exceptions are listed oldest cause first; the last one is what was raised.
  const raised = values.at(-1);
  if (raised === undefined) return [`exception: none recorded (${clean(event.title ?? event.message ?? "no title", 120)})`];
  const chained = values.length > 1 ? ` (+${String(values.length - 1)} earlier in the chain)` : "";
  const lines = [`exception: ${clean(raised.type ?? "Error", 100)}: ${clean(raised.value ?? "", VALUE_LIMIT)}${chained}`];
  const inApp = (raised.stacktrace?.frames ?? []).filter((frame) => frame.inApp === true).reverse();
  if (inApp.length === 0) {
    lines.push("in-app frames: none (all frames are library code)");
    return lines;
  }
  const shown = inApp.slice(0, MAX_FRAMES);
  lines.push(`in-app frames, innermost first (${String(shown.length)} of ${String(inApp.length)}):`);
  for (const frame of shown) lines.push(`  ${frameLine(frame)}`);
  const top = inApp[0];
  const source = top === undefined ? undefined : sourceLine(top);
  if (source !== undefined) lines.push(`source of top frame: ${source}`);
  return lines;
}

/** One breadcrumb as a line: time, category, level, then its message or its URL. */
function breadcrumbText(crumb: { message?: string | null | undefined; data?: Record<string, unknown> | null | undefined }): string {
  if (typeof crumb.message === "string" && crumb.message !== "") return clean(crumb.message, BREADCRUMB_LIMIT);
  const data = crumb.data ?? {};
  const url = cleanUrl(data["url"], 120);
  if (url === "") return "";
  const method = typeof data["method"] === "string" ? clean(data["method"], 10) : "";
  const status = typeof data["status_code"] === "number" ? ` -> ${String(data["status_code"])}` : "";
  return clean(`${method} ${url}${status}`.trim(), BREADCRUMB_LIMIT);
}

/**
 * The last breadcrumbs of an event, oldest first, each cut to 200 characters.
 *
 * @param event - The full event.
 * @returns Lines, or none when the event has no breadcrumbs.
 */
export function breadcrumbLines(event: SentryEvent): string[] {
  const entry = event.entries?.find((candidate) => candidate.type === "breadcrumbs");
  const parsed = BreadcrumbsDataSchema.safeParse(entry?.data);
  const crumbs = parsed.success ? parsed.data.values.slice(-MAX_BREADCRUMBS) : [];
  if (crumbs.length === 0) return [];
  return [
    `last ${String(crumbs.length)} breadcrumbs:`,
    ...crumbs.map((crumb) => `  ${when(crumb.timestamp).slice(11)} ${clean(crumb.category ?? "", 30)} ${clean(crumb.level ?? "", 10)} ${breadcrumbText(crumb)}`.replace(/ +/g, " ").trimEnd()),
  ];
}

/**
 * The request an event was raised in: method and URL without the query string.
 *
 * @param event - The full event.
 * @returns One line, or none when the event has no request.
 */
export function requestLines(event: SentryEvent): string[] {
  const entry = event.entries?.find((candidate) => candidate.type === "request");
  const parsed = RequestDataSchema.safeParse(entry?.data);
  if (!parsed.success || typeof parsed.data.url !== "string") return [];
  return [`request: ${clean(parsed.data.method ?? "GET", 10)} ${cleanUrl(parsed.data.url, 200)}`];
}

/**
 * An event's tags as one line, at most fifteen, each value cut at 80 characters.
 *
 * @param event - The full event.
 * @returns One line, or none when the event has no tags.
 */
export function tagLines(event: SentryEvent): string[] {
  const tags = (event.tags ?? []).slice(0, MAX_EVENT_TAGS);
  if (tags.length === 0) return [];
  return [`tags: ${tags.map((tag) => `${clean(tag.key, 40)}=${clean(tag.value ?? "", 80)}`).join(", ")}`];
}
