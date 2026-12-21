import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { SentryContext } from "../context.js";
import { failure, success } from "../utils/format.js";
import { issuePath, resolveIssue } from "../utils/issue-ref.js";
import { TagValueListSchema } from "../utils/schemas.js";
import { clean, count, when } from "../utils/text.js";

/** A tag key: letters, digits and the few separators Sentry allows, starting alphanumeric so `.` and `..` never reach a path. */
const TAG_KEY = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;

const parameters = z
  .object({
    issue: z.string().trim().min(1).max(100).describe("A short id such as ES-API-3F1, or a numeric issue id."),
    key: z.string().trim().min(1).max(64).describe("The tag, such as environment, release, transaction, url, browser, os or server_name."),
    limit: z.number().int().min(1).max(10).optional().describe("Values to list, at most 10. Defaults to 5."),
  })
  .strict();

/**
 * `tag_values`: the most common values of one tag across an issue's events.
 *
 * @param context - The voice's client, organisation, scope and caps.
 * @returns The tool.
 */
export function createTagValuesTool(context: SentryContext): Tool<z.infer<typeof parameters>> {
  return {
    name: "tag_values",
    description: "Show the most common values of one tag across an issue's events: value | count | last seen. Use it to see which release, browser or transaction an error clusters on.",
    parameters,
    execute: async (input) => {
      if (!TAG_KEY.test(input.key)) return failure("key must be a tag name such as release, environment or transaction.");
      const found = await resolveIssue(context, input.issue);
      if (!found.ok) return failure(found.message);
      const limit = input.limit ?? 5;
      // Sentry documents sort=count (most events first); without it values come in id order, first page only.
      const answer = await context.client.get({ path: `${issuePath(context, found.issue)}/tags/${encodeURIComponent(input.key)}/values/`, query: new URLSearchParams({ sort: "count" }), what: `the ${clean(input.key, 64)} values of issue ${input.issue}` }, TagValueListSchema);
      if (!answer.ok) return failure(answer.message);
      const values = [...answer.data].sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, limit);
      const header = `${String(values.length)} value${values.length === 1 ? "" : "s"} of ${clean(input.key, 64)} on ${clean(found.issue.shortId ?? found.issue.id, 40)}, most common first`;
      if (values.length === 0) return success([header, "No values recorded for that tag."], context.maxChars);
      return success([header, ...values.map((value) => [clean(value.value ?? value.name ?? "?", 100), count(value.count), when(value.lastSeen)].join(" | "))], context.maxChars);
    },
  };
}
