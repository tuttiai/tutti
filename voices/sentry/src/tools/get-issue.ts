import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { SentryContext } from "../context.js";
import { breadcrumbLines, exceptionLines } from "../utils/event-render.js";
import { failure, success } from "../utils/format.js";
import { issuePath, resolveIssue } from "../utils/issue-ref.js";
import { EventSchema, TagSummaryListSchema, type SentryIssue } from "../utils/schemas.js";
import { clean, count, when } from "../utils/text.js";

/** The tags summarised on an issue. `transaction` is preferred to `url`; browser and os show when present. */
const SUMMARY_KEYS = ["environment", "release", "transaction", "url", "browser", "os"] as const;

const parameters = z.object({ issue: z.string().trim().min(1).max(100).describe("A short id such as ES-API-3F1, or a numeric issue id.") }).strict();

/** Hourly event counts for the last 24 hours as one line, oldest first. */
function hourlyLine(issue: SentryIssue): string | undefined {
  const buckets = issue.stats?.["24h"];
  if (buckets === undefined || buckets.length === 0) return undefined;
  return `events per hour, last 24h, oldest first: ${buckets.slice(-24).map((bucket) => String(bucket[1])).join(",")}`;
}

/** The release's version, cut. */
function releaseText(release: { version: string } | null | undefined): string {
  return release === null || release === undefined ? "?" : clean(release.version, 60);
}

/** The top three values of each summarised tag, one line each. */
function tagSummaryLines(summary: z.infer<typeof TagSummaryListSchema>): string[] {
  const byKey = new Map(summary.map((tag) => [tag.key, tag.topValues ?? []]));
  const lines: string[] = [];
  for (const key of SUMMARY_KEYS) {
    if (key === "url" && (byKey.get("transaction")?.length ?? 0) > 0) continue;
    const values = (byKey.get(key) ?? []).slice(0, 3);
    if (values.length === 0) continue;
    lines.push(`top ${key}: ${values.map((value) => `${clean(value.value ?? value.name ?? "?", 80)} (${count(value.count)})`).join(", ")}`);
  }
  return lines;
}

/**
 * `get_issue`: one issue summarised, with its latest event's exception.
 *
 * @param context - The voice's client, organisation, scope and caps.
 * @returns The tool.
 */
export function createGetIssueTool(context: SentryContext): Tool<z.infer<typeof parameters>> {
  return {
    name: "get_issue",
    description:
      "Summarise one Sentry issue: title, culprit, status, first/last seen, events, users, releases, hourly counts, top tag values, then the latest event's exception with in-app frames only, the source line, and the last breadcrumbs. Pass a short id like ES-API-3F1.",
    parameters,
    execute: async (input) => {
      const found = await resolveIssue(context, input.issue);
      if (!found.ok) return failure(found.message);
      const { issue } = found;
      const base = issuePath(context, issue);
      const tagParams = new URLSearchParams();
      for (const key of SUMMARY_KEYS) tagParams.append("key", key);
      const [tags, latest] = await Promise.all([
        context.client.get({ path: `${base}/tags/`, query: tagParams, what: `the tags of issue ${issue.shortId ?? issue.id}` }, TagSummaryListSchema),
        context.client.get({ path: `${base}/events/latest/`, what: `the latest event of issue ${issue.shortId ?? issue.id}` }, EventSchema),
      ]);
      const lines = [
        `${clean(issue.shortId ?? issue.id, 40)}: ${clean(issue.title ?? "(no title)", 200)}`,
        `culprit: ${clean(issue.culprit ?? "?", 120)}`,
        `project ${clean(issue.project.slug, 40)} | level ${clean(issue.level ?? "?", 10)} | ${clean(issue.status ?? "?", 20)}/${clean(issue.substatus ?? "?", 20)} | priority ${clean(issue.priority ?? "?", 10)}`,
        `first seen ${when(issue.firstSeen)} | last seen ${when(issue.lastSeen)} | events ${count(issue.count)} | users ${count(issue.userCount)}`,
        `first release ${releaseText(issue.firstRelease)} | last release ${releaseText(issue.lastRelease)}`,
      ];
      const hourly = hourlyLine(issue);
      if (hourly !== undefined) lines.push(hourly);
      lines.push(...(tags.ok ? tagSummaryLines(tags.data) : [`tags unavailable: ${tags.message}`]));
      if (latest.ok) lines.push(...exceptionLines(latest.data), ...breadcrumbLines(latest.data));
      else lines.push(`latest event unavailable: ${latest.message}`);
      const permalink = issue.permalink === null || issue.permalink === undefined ? "" : `permalink: ${clean(issue.permalink, 200)}`;
      return success(lines, context.maxChars, permalink);
    },
  };
}
