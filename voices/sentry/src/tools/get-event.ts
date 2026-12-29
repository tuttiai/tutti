import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { SentryContext } from "../context.js";
import { breadcrumbLines, exceptionLines, requestLines, tagLines } from "../utils/event-render.js";
import { failure, success } from "../utils/format.js";
import { issuePath, resolveIssue } from "../utils/issue-ref.js";
import { EventSchema } from "../utils/schemas.js";
import { clean, when } from "../utils/text.js";

/** An event id as Sentry writes it: 32 hex digits. */
const EVENT_ID = /^[0-9a-f]{32}$/i;
const NAMED = new Set(["latest", "oldest", "recommended"]);

const parameters = z
  .object({
    issue: z.string().trim().min(1).max(100).describe("A short id such as ES-API-3F1, or a numeric issue id."),
    event: z.string().trim().min(1).max(40).describe("latest, oldest, recommended, or an event id from list_issue_events."),
  })
  .strict();

/**
 * `get_event`: one event's exception, request and tags.
 *
 * @param context - The voice's client, organisation, scope and caps.
 * @returns The tool.
 */
export function createGetEventTool(context: SentryContext): Tool<z.infer<typeof parameters>> {
  return {
    name: "get_event",
    description:
      "Show one event of a Sentry issue: its exception (type, value, in-app frames only, source line), last breadcrumbs, request URL and method, and up to 15 tags. event is latest, oldest, recommended, or an event id.",
    parameters,
    execute: async (input) => {
      const which = input.event.toLowerCase();
      if (!NAMED.has(which) && !EVENT_ID.test(input.event)) {
        return failure("event must be latest, oldest, recommended, or a 32-character event id from list_issue_events.");
      }
      const found = await resolveIssue(context, input.issue);
      if (!found.ok) return failure(found.message);
      const answer = await context.client.get({ path: `${issuePath(context, found.issue)}/events/${encodeURIComponent(which)}/`, what: `event ${clean(input.event, 40)} of issue ${input.issue}` }, EventSchema);
      if (!answer.ok) return failure(answer.message);
      const event = answer.data;
      return success(
        [
          `event ${clean(event.id, 40)} of ${clean(found.issue.shortId ?? found.issue.id, 40)} at ${when(event.dateCreated)}`,
          ...exceptionLines(event),
          ...requestLines(event),
          ...tagLines(event),
          ...breadcrumbLines(event),
        ],
        context.maxChars,
      );
    },
  };
}
