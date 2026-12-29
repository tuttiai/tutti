import type { SentryContext } from "../context.js";
import { IssueSchema, ShortIdSchema, type SentryIssue } from "./schemas.js";

/** A numeric issue id. */
const NUMERIC_ID = /^\d{1,20}$/;
/** A short id such as ES-API-3F1: the project's slug in capitals, a dash, a base-36 counter. */
const SHORT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}-[A-Za-z0-9]{1,12}$/;

/** An issue, or the sentence to hand the model instead. */
export type IssueResult = { readonly ok: true; readonly issue: SentryIssue } | { readonly ok: false; readonly message: string };

/** The issue-scoped path prefix for a numeric id. */
export function issuePath(context: SentryContext, issue: SentryIssue): string {
  return `/organizations/${encodeURIComponent(context.org)}/issues/${encodeURIComponent(issue.id)}`;
}

/**
 * Find an issue by short id or numeric id, and refuse one outside the project list.
 *
 * Every tool that takes an `issue` goes through here first, so the project list is checked
 * before any event, tag or release data is read. A short id costs one extra request, because
 * Sentry's event endpoints take the numeric id.
 *
 * @param context - The voice's client, organisation and scope.
 * @param reference - What the model passed as `issue`.
 * @returns The issue, or the sentence to return.
 */
export async function resolveIssue(context: SentryContext, reference: string): Promise<IssueResult> {
  const ref = reference.trim();
  const org = encodeURIComponent(context.org);
  let id: string;
  if (NUMERIC_ID.test(ref)) {
    id = ref;
  } else if (SHORT_ID.test(ref)) {
    const found = await context.client.get({ path: `/organizations/${org}/shortids/${encodeURIComponent(ref.toUpperCase())}/`, what: `issue ${ref.toUpperCase()}` }, ShortIdSchema);
    if (!found.ok) return { ok: false, message: found.message };
    id = found.data.groupId;
  } else {
    return { ok: false, message: "That is not an issue id. Pass a short id such as ES-API-3F1, or a numeric id, as search_issues shows them." };
  }
  const detail = await context.client.get({ path: `/organizations/${org}/issues/${encodeURIComponent(id)}/`, what: `issue ${ref.toUpperCase()}` }, IssueSchema);
  if (!detail.ok) return { ok: false, message: detail.message };
  if (!context.scope.allows(detail.data.project.slug)) {
    return { ok: false, message: `Issue ${ref.toUpperCase()} is in a project this voice is not allowed to read. Use search_issues to see the projects it may.` };
  }
  return { ok: true, issue: detail.data };
}
