import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { LinearClient } from "../client.js";
import { ALL_LABELS, TEAM_LABELS } from "../documents.js";
import { failure, untrusted } from "../utils/format.js";
import { LabelsAnswerSchema } from "../utils/schemas.js";

const parameters = z.object({ team: z.string().min(1).max(20).optional().describe("Team key. Omit for every label in the workspace.") }).strict();

/**
 * `list_labels`: the labels a team can use, workspace labels included.
 *
 * @param client - The Linear client.
 * @returns The tool.
 */
export function createListLabelsTool(client: LinearClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_labels",
    description: "List Linear labels. With a team key: that team's labels plus the workspace's. Without: every label, each tagged with its team or 'workspace'.",
    parameters,
    execute: async (input) => {
      const call = input.team === undefined
        ? { document: ALL_LABELS, what: "labels" }
        : { document: TEAM_LABELS, variables: { key: input.team }, what: `labels of team ${input.team}` };
      const answer = await client.graphql(call, LabelsAnswerSchema);
      if (!answer.ok) return failure(answer.message);
      return untrusted("list_labels", answer.data.issueLabels.nodes.map((l) => ({ name: l.name, scope: l.team?.key ?? "workspace" })));
    },
  };
}
