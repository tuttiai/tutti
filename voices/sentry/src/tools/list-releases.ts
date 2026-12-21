import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { SentryContext } from "../context.js";
import { failure, success } from "../utils/format.js";
import { ReleaseListSchema, type SentryRelease } from "../utils/schemas.js";
import { clean, count, when } from "../utils/text.js";

const parameters = z
  .object({
    project: z.string().trim().min(1).max(100).optional().describe("A project slug. Unset, every project this voice may read."),
    limit: z.number().int().min(1).max(10).optional().describe("Releases to list, at most 10. Defaults to 5."),
  })
  .strict();

/** One release as a line: `version | created | last deploy env + time | new issues | commits`. */
function releaseLine(release: SentryRelease): string {
  const deploy = release.lastDeploy;
  const deployText = deploy === null || deploy === undefined ? "no deploy" : `${clean(deploy.environment ?? "?", 30)} ${when(deploy.dateFinished ?? deploy.dateStarted)}`;
  return [clean(release.version, 60), when(release.dateCreated), deployText, count(release.newGroups), count(release.commitCount)].join(" | ");
}

/**
 * `list_releases`: the newest releases, one line each.
 *
 * @param context - The voice's client, organisation, scope and caps.
 * @returns The tool.
 */
export function createListReleasesTool(context: SentryContext): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_releases",
    description: "List the newest Sentry releases, one line each: version | created | last deploy env + time | new issues | commits. Use it to see what shipped just before an incident.",
    parameters,
    execute: async (input) => {
      if (input.project !== undefined && !context.scope.allows(input.project)) return failure(context.scope.refusal(input.project));
      const slugs = input.project === undefined ? context.scope.list : [input.project];
      let projectIds: readonly string[] = [];
      if (slugs !== undefined) {
        const resolved = await context.resolveProjects(slugs);
        if (!resolved.ok) return failure(resolved.message);
        projectIds = resolved.ids;
      }
      const limit = input.limit ?? 5;
      const params = new URLSearchParams({ per_page: String(limit) });
      for (const id of projectIds.length === 0 ? ["-1"] : projectIds) params.append("project", id);
      const answer = await context.client.get({ path: `/organizations/${encodeURIComponent(context.org)}/releases/`, query: params, what: "the release list" }, ReleaseListSchema);
      if (!answer.ok) return failure(answer.message);
      const releases = answer.data.slice(0, limit);
      const header = `${String(releases.length)} release${releases.length === 1 ? "" : "s"}, newest first`;
      if (releases.length === 0) return success([header, "No releases found."], context.maxChars);
      return success([header, ...releases.map(releaseLine)], context.maxChars);
    },
  };
}
