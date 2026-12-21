import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { SentryContext } from "../context.js";
import { failure, success } from "../utils/format.js";
import { IssueListSchema, type SentryIssue } from "../utils/schemas.js";
import { clean, count, when } from "../utils/text.js";

/** The query words that name a project. With a project list set they could widen the search past it. */
const PROJECT_TOKEN = /(^|[\s(!-])project(_id|\.id)?\s*:/i;

const parameters = z
  .object({
    query: z.string().trim().max(300).optional().describe("Sentry issue search, such as 'is:unresolved TypeError' or 'is:for_review level:error'. Defaults to is:unresolved."),
    project: z.string().trim().min(1).max(100).optional().describe("A project slug to search. Unset, every project this voice may read."),
    environment: z.string().trim().min(1).max(64).optional().describe("Environment to search. Defaults to the voice's configured environment."),
    period: z.enum(["1h", "24h", "7d", "14d"]).optional().describe("Only issues with events in this period. Defaults to 24h."),
    sort: z.enum(["date", "new", "freq", "user"]).optional().describe("date: last seen. new: first seen. freq: most events. user: most users. Defaults to date."),
    limit: z.number().int().min(1).max(25).optional().describe("Issues to return, at most 25. Defaults to 10."),
  })
  .strict();

/** One issue as a line: `SHORT-ID | project | substatus | level | events | users | first | last | title | culprit`. */
function issueLine(issue: SentryIssue): string {
  return [
    clean(issue.shortId ?? issue.id, 40),
    clean(issue.project.slug, 40),
    clean(issue.substatus ?? issue.status ?? "?", 20),
    clean(issue.level ?? "?", 10),
    count(issue.count),
    count(issue.userCount),
    when(issue.firstSeen),
    when(issue.lastSeen),
    clean(issue.title ?? "(no title)", 120),
    clean(issue.culprit ?? "", 100),
  ].join(" | ");
}

/**
 * `search_issues`: grouped issues, one line each, never events.
 *
 * @param context - The voice's client, organisation, scope and caps.
 * @returns The tool.
 */
export function createSearchIssuesTool(context: SentryContext): Tool<z.infer<typeof parameters>> {
  return {
    name: "search_issues",
    description:
      "Search Sentry issues (grouped errors), one line each: SHORT-ID | project | substatus | level | events | users | first seen | last seen | title | culprit. Start here to find an incident; pass a SHORT-ID to get_issue.",
    parameters,
    execute: async (input) => {
      if (context.scope.list !== undefined && PROJECT_TOKEN.test(input.query ?? "")) {
        return failure("This voice is limited to a list of projects, so a project: term in the query is refused. Use the project parameter instead.");
      }
      if (input.project !== undefined && !context.scope.allows(input.project)) return failure(context.scope.refusal(input.project));
      const slugs = input.project === undefined ? context.scope.list : [input.project];
      let projectIds: readonly string[] = [];
      if (slugs !== undefined) {
        const resolved = await context.resolveProjects(slugs);
        if (!resolved.ok) return failure(resolved.message);
        projectIds = resolved.ids;
      }
      const limit = input.limit ?? 10;
      const params = new URLSearchParams({
        query: input.query === undefined || input.query === "" ? "is:unresolved" : input.query,
        statsPeriod: input.period ?? "24h",
        sort: input.sort ?? "date",
        limit: String(limit),
      });
      for (const id of projectIds.length === 0 ? ["-1"] : projectIds) params.append("project", id);
      const environment = input.environment ?? context.environment;
      if (environment !== undefined) params.set("environment", environment);

      const answer = await context.client.get({ path: `/organizations/${encodeURIComponent(context.org)}/issues/`, query: params, what: "the issue search" }, IssueListSchema);
      if (!answer.ok) return failure(answer.message);
      // The project filter is the request; this is the check, in case Sentry widens it.
      const issues = answer.data.filter((issue) => context.scope.allows(issue.project.slug)).slice(0, limit);
      const header = `${String(issues.length)} issue${issues.length === 1 ? "" : "s"} (period ${input.period ?? "24h"}, sort ${input.sort ?? "date"}${environment === undefined ? "" : `, env ${clean(environment, 64)}`}; shown up to ${String(limit)})`;
      if (issues.length === 0) return success([header, "No issues matched. Widen the period, drop the environment, or loosen the query."], context.maxChars);
      return success([header, ...issues.map(issueLine)], context.maxChars);
    },
  };
}
