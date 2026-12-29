import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { SentryContext } from "../context.js";
import { failure, success } from "../utils/format.js";
import { issuePath, resolveIssue } from "../utils/issue-ref.js";
import { EventListSchema, type SentryEventListItem } from "../utils/schemas.js";
import { clean, cleanUrl, when } from "../utils/text.js";

const parameters = z
  .object({
    issue: z.string().trim().min(1).max(100).describe("A short id such as ES-API-3F1, or a numeric issue id."),
    limit: z.number().int().min(1).max(10).optional().describe("Events to list, at most 10. Defaults to 5."),
    query: z.string().trim().max(300).optional().describe("Narrow the events by tag, such as 'release:1.4.2' or 'environment:production'."),
  })
  .strict();

/** The value of a tag on a listed event. */
function tagOf(event: SentryEventListItem, key: string): string | undefined {
  return event.tags?.find((tag) => tag.key === key)?.value ?? undefined;
}

/** One event as a line: `id | timestamp | release | transaction or url | message`. */
function eventLine(event: SentryEventListItem): string {
  const where = tagOf(event, "transaction") ?? cleanUrl(tagOf(event, "url"), 100);
  return [
    clean(event.id, 40),
    when(event.dateCreated),
    clean(tagOf(event, "release") ?? "?", 60),
    clean(where === undefined || where === "" ? "?" : where, 100),
    clean(event.message ?? event.title ?? "", 200),
  ].join(" | ");
}

/**
 * `list_issue_events`: a few recent events of an issue, one line each.
 *
 * @param context - The voice's client, organisation, scope and caps.
 * @returns The tool.
 */
export function createListIssueEventsTool(context: SentryContext): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_issue_events",
    description: "List recent events of one Sentry issue, one line each: id | timestamp | release | transaction or url | message. Pass an id to get_event.",
    parameters,
    execute: async (input) => {
      const found = await resolveIssue(context, input.issue);
      if (!found.ok) return failure(found.message);
      const limit = input.limit ?? 5;
      const params = new URLSearchParams({ per_page: String(limit), full: "false" });
      if (input.query !== undefined && input.query !== "") params.set("query", input.query);
      const answer = await context.client.get({ path: `${issuePath(context, found.issue)}/events/`, query: params, what: `the events of issue ${input.issue}` }, EventListSchema);
      if (!answer.ok) return failure(answer.message);
      const events = answer.data.slice(0, limit);
      const header = `${String(events.length)} event${events.length === 1 ? "" : "s"} of ${clean(found.issue.shortId ?? found.issue.id, 40)}, newest first`;
      if (events.length === 0) return success([header, "No events matched."], context.maxChars);
      return success([header, ...events.map(eventLine)], context.maxChars);
    },
  };
}
