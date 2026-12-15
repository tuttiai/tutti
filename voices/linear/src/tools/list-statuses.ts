import { z } from "zod";
import type { Tool } from "@tuttiai/types";

import type { LinearClient } from "../client.js";
import { TEAM_STATES } from "../documents.js";
import { failure, untrusted } from "../utils/format.js";
import { StatesSchema } from "../utils/schemas.js";

const parameters = z.object({ team: z.string().min(1).max(20).describe("Team key, such as PAT.") }).strict();

/**
 * `list_statuses`: a team's workflow states, with their type.
 *
 * @param client - The Linear client.
 * @returns The tool.
 */
export function createListStatusesTool(client: LinearClient): Tool<z.infer<typeof parameters>> {
  return {
    name: "list_statuses",
    description: "List a team's workflow states in board order, each with its type (triage, backlog, unstarted, started, completed or canceled). Use the names with update_issue.",
    parameters,
    execute: async (input) => {
      const answer = await client.graphql({ document: TEAM_STATES, variables: { key: input.team }, what: `states of team ${input.team}` }, StatesSchema);
      if (!answer.ok) return failure(answer.message);
      const states = [...answer.data.workflowStates.nodes].sort((a, b) => a.position - b.position);
      if (states.length === 0) return failure(`No workflow states found for team "${input.team}". Check the team key.`);
      return untrusted("list_statuses", states.map((s) => ({ name: s.name, type: s.type })));
    },
  };
}
