import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { LinearClient } from "../client.js";
import { CREATE_ISSUE } from "../documents.js";
import { failure } from "../utils/format.js";
import { resolveLabelIds, resolveProjectId, resolveTeamId, resolveUserId, type Resolved } from "../utils/resolve.js";
import { IssueMutationSchema } from "../utils/schemas.js";

const parameters = z
  .object({
    team: z.string().min(1).max(20).describe("Team key, such as PAT."),
    title: z.string().min(1).max(255).describe("One-line summary."),
    description: z.string().max(50000).optional().describe("Markdown body."),
    labels: z.array(z.string().min(1)).max(10).optional().describe("Label names; each must exist for the team or the workspace."),
    priority: z.number().int().min(0).max(4).optional().describe("0 none, 1 urgent, 2 high, 3 medium, 4 low."),
    project: z.string().min(1).optional().describe("Project name."),
    assignee: z.string().min(1).optional().describe("Assignee's email, name or display name."),
  })
  .strict();

type Input = z.infer<typeof parameters>;

/** Resolve an optional name to an id; a missing name is no id, not a failure. */
async function maybe(name: string | undefined, resolve: (name: string) => Promise<Resolved<string>>): Promise<Resolved<string | undefined>> {
  return name === undefined ? { ok: true, data: undefined } : resolve(name);
}

/** Every name in the input turned into the ids `issueCreate` wants. */
async function inputFor(client: LinearClient, input: Input): Promise<Resolved<Record<string, unknown>>> {
  const team = await resolveTeamId(client, input.team);
  if (!team.ok) return team;
  const labels = input.labels === undefined ? { ok: true as const, data: undefined } : await resolveLabelIds(client, input.team, input.labels);
  if (!labels.ok) return labels;
  const project = await maybe(input.project, (n) => resolveProjectId(client, n));
  if (!project.ok) return project;
  const assignee = await maybe(input.assignee, (n) => resolveUserId(client, n));
  if (!assignee.ok) return assignee;
  const body: Record<string, unknown> = { teamId: team.data, title: input.title };
  if (input.description !== undefined) body["description"] = input.description;
  if (labels.data !== undefined) body["labelIds"] = labels.data;
  if (input.priority !== undefined) body["priority"] = input.priority;
  if (project.data !== undefined) body["projectId"] = project.data;
  if (assignee.data !== undefined) body["assigneeId"] = assignee.data;
  return { ok: true, data: body };
}

/**
 * `create_issue`: file a new issue, resolving team, label, project and assignee names to ids.
 *
 * @param client - The Linear client.
 * @returns The tool.
 */
export function createCreateIssueTool(client: LinearClient): Tool<Input> {
  return {
    name: "create_issue",
    description:
      "Create a Linear issue in a team. Pass label, project and assignee by name; the voice resolves them to ids and refuses an unknown name with the list of valid ones. Search first with search_issues to avoid duplicates. Returns the new identifier and url.",
    parameters,
    destructive: true,
    execute: async (input) => {
      const body = await inputFor(client, input);
      if (!body.ok) return failure(body.message);
      const answer = await client.graphql({ document: CREATE_ISSUE, variables: { input: body.data }, what: `new issue in team ${input.team}` }, IssueMutationSchema);
      if (!answer.ok) return failure(answer.message);
      const issue = answer.data.issue;
      if (!answer.data.success || issue === null) return failure("Linear did not create the issue. Check the team key and the API key user's access, then try again.");
      return { content: `Created ${issue.identifier}: ${issue.url}` };
    },
  };
}
