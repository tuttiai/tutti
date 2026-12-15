import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { LinearClient } from "../client.js";
import { UPDATE_ISSUE } from "../documents.js";
import { failure } from "../utils/format.js";
import { resolveIssue, resolveLabelIds, resolveStateId, resolveUserId, type Resolved } from "../utils/resolve.js";
import { IssueMutationSchema } from "../utils/schemas.js";

const parameters = z
  .object({
    issue: z.string().min(1).max(100).describe("Issue identifier such as PAT-123, or its id."),
    status: z.string().min(1).optional().describe("State name to move the issue to, such as 'In Progress'."),
    add_labels: z.array(z.string().min(1)).max(10).optional().describe("Label names to add; the issue keeps its other labels."),
    remove_labels: z.array(z.string().min(1)).max(10).optional().describe("Label names to remove."),
    set_labels: z.array(z.string().min(1)).max(10).optional().describe("Replace the WHOLE label set with these names. Only when asked to; prefer add_labels and remove_labels."),
    assignee: z.string().min(1).optional().describe("Assignee's email, name or display name, or 'none' to unassign."),
    title: z.string().min(1).max(255).optional(),
    description: z.string().max(50000).optional().describe("Markdown; replaces the whole description."),
  })
  .strict();

type Input = z.infer<typeof parameters>;

/** Resolve names to ids for the fields given, in the issue's team. */
async function changesFor(client: LinearClient, input: Input, teamKey: string): Promise<Resolved<Record<string, unknown>>> {
  const body: Record<string, unknown> = {};
  const labelFields: [string[] | undefined, string][] = [
    [input.add_labels, "addedLabelIds"], [input.remove_labels, "removedLabelIds"], [input.set_labels, "labelIds"],
  ];
  for (const [names, target] of labelFields) {
    if (names === undefined) continue;
    const ids = await resolveLabelIds(client, teamKey, names);
    if (!ids.ok) return ids;
    body[target] = ids.data;
  }
  if (input.status !== undefined) {
    const state = await resolveStateId(client, teamKey, input.status);
    if (!state.ok) return state;
    body["stateId"] = state.data;
  }
  if (input.assignee !== undefined) {
    const user = input.assignee.toLowerCase() === "none" ? { ok: true as const, data: null } : await resolveUserId(client, input.assignee);
    if (!user.ok) return user;
    body["assigneeId"] = user.data;
  }
  if (input.title !== undefined) body["title"] = input.title;
  if (input.description !== undefined) body["description"] = input.description;
  return { ok: true, data: body };
}

/**
 * `update_issue`: change status, labels, assignee, title or description by name.
 *
 * @param client - The Linear client.
 * @returns The tool.
 */
export function createUpdateIssueTool(client: LinearClient): Tool<Input> {
  return {
    name: "update_issue",
    description:
      "Update a Linear issue: move it to a status by name, add or remove labels by name (other labels are kept), set the assignee, retitle or rewrite the description. Only the fields passed change.",
    parameters,
    destructive: true,
    execute: async (input) => {
      const issue = await resolveIssue(client, input.issue);
      if (!issue.ok) return failure(issue.message);
      const body = await changesFor(client, input, issue.data.teamKey);
      if (!body.ok) return failure(body.message);
      if (Object.keys(body.data).length === 0) return failure("Nothing to change. Pass at least one of status, add_labels, remove_labels, set_labels, assignee, title or description.");
      const answer = await client.graphql({ document: UPDATE_ISSUE, variables: { id: issue.data.id, input: body.data }, what: `issue ${input.issue}` }, IssueMutationSchema);
      if (!answer.ok) return failure(answer.message);
      if (!answer.data.success || answer.data.issue === null) return failure(`Linear did not update ${input.issue}. Check the API key user's access and try again.`);
      return { content: `Updated ${answer.data.issue.identifier}: ${answer.data.issue.url}` };
    },
  };
}
