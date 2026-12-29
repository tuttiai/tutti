import type { z } from "zod";

import type { LinearClient, LinearResult } from "../client.js";
import { FIND_PROJECT, FIND_USER, RESOLVE_ISSUE, RESOLVE_TEAM, TEAM_LABELS, TEAM_STATES } from "../documents.js";
import { LabelsAnswerSchema, ProjectsSchema, ResolvedIssueSchema, StatesSchema, TeamsSchema, UsersSchema } from "./schemas.js";

/** A name resolved to an id, or the sentence to hand the model. */
export type Resolved<T> = LinearResult<T>;

const miss = (message: string): { ok: false; message: string } => ({ ok: false, message });

/** Compare names the way people type them. */
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Resolve a team key to the team's id.
 *
 * @param client - The Linear client.
 * @param key - The team key, such as `PAT`.
 * @returns The id, or a sentence naming the key that matched nothing.
 */
export async function resolveTeamId(client: LinearClient, key: string): Promise<Resolved<string>> {
  const answer = await client.graphql({ document: RESOLVE_TEAM, variables: { key }, what: `team ${key}` }, TeamsSchema);
  if (!answer.ok) return answer;
  const team = answer.data.teams.nodes[0];
  return team === undefined ? miss(`No Linear team has the key "${key}". Call list_statuses or list_labels with a team key the workspace uses (the prefix of its issue identifiers).`) : { ok: true, data: team.id };
}

/**
 * Resolve an issue reference, an identifier or an id, to its id and team key.
 *
 * @param client - The Linear client.
 * @param ref - `PAT-123` or the issue's UUID.
 * @returns The id and team key, or a sentence when no such issue is visible.
 */
export async function resolveIssue(client: LinearClient, ref: string): Promise<Resolved<{ id: string; teamKey: string }>> {
  const answer = await client.graphql({ document: RESOLVE_ISSUE, variables: { id: ref }, what: `issue ${ref}` }, ResolvedIssueSchema);
  if (!answer.ok) return answer;
  return { ok: true, data: { id: answer.data.issue.id, teamKey: answer.data.issue.team.key } };
}

/**
 * Resolve label names, matched case-insensitively among the team's and the workspace's.
 *
 * @param client - The Linear client.
 * @param teamKey - The team whose labels may be used.
 * @param names - The label names asked for.
 * @returns Their ids in order, or a sentence listing the names that exist.
 */
export async function resolveLabelIds(client: LinearClient, teamKey: string, names: readonly string[]): Promise<Resolved<string[]>> {
  const answer = await client.graphql({ document: TEAM_LABELS, variables: { key: teamKey }, what: `labels of team ${teamKey}` }, LabelsAnswerSchema);
  if (!answer.ok) return answer;
  const known = answer.data.issueLabels.nodes;
  const ids: string[] = [];
  for (const name of names) {
    const found = known.find((label) => same(label.name, name));
    if (found === undefined) return miss(`No label "${name}" for team ${teamKey}. Existing labels: ${known.map((l) => l.name).join(", ")}. Use one of these, or create the label in Linear first.`);
    ids.push(found.id);
  }
  return { ok: true, data: ids };
}

/**
 * Resolve a workflow state name within a team.
 *
 * @param client - The Linear client.
 * @param teamKey - The team whose workflow is read.
 * @param name - The state's name, such as `In Progress`.
 * @returns The state id, or a sentence listing the team's states.
 */
export async function resolveStateId(client: LinearClient, teamKey: string, name: string): Promise<Resolved<string>> {
  const answer = await client.graphql({ document: TEAM_STATES, variables: { key: teamKey }, what: `states of team ${teamKey}` }, StatesSchema);
  if (!answer.ok) return answer;
  const states = answer.data.workflowStates.nodes;
  const found = states.find((state) => same(state.name, name));
  return found === undefined ? miss(`No status "${name}" for team ${teamKey}. Its statuses: ${states.map((s) => s.name).join(", ")}.`) : { ok: true, data: found.id };
}

/** Resolve one entity by a single lookup that must match exactly one row. */
async function resolveOne<T>(
  client: LinearClient,
  lookup: { document: string; variables: Record<string, unknown>; what: string },
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  rows: (data: T) => { id: string }[],
): Promise<Resolved<string>> {
  const answer = await client.graphql(lookup, schema);
  if (!answer.ok) return answer;
  const found = rows(answer.data);
  if (found.length === 1 && found[0] !== undefined) return { ok: true, data: found[0].id };
  return miss(found.length === 0 ? `No match for ${lookup.what}. Check the spelling, or leave it out.` : `More than one match for ${lookup.what}. Use the full email or exact name.`);
}

/**
 * Resolve a person by email, name or display name.
 *
 * @param client - The Linear client.
 * @param ref - What identifies the person.
 * @returns The user id, or a sentence when none or several match.
 */
export function resolveUserId(client: LinearClient, ref: string): Promise<Resolved<string>> {
  return resolveOne(client, { document: FIND_USER, variables: { ref }, what: `user "${ref}"` }, UsersSchema, (d) => d.users.nodes);
}

/**
 * Resolve a project by name.
 *
 * @param client - The Linear client.
 * @param name - The project's name.
 * @returns The project id, or a sentence when none or several match.
 */
export function resolveProjectId(client: LinearClient, name: string): Promise<Resolved<string>> {
  return resolveOne(client, { document: FIND_PROJECT, variables: { name }, what: `project "${name}"` }, ProjectsSchema, (d) => d.projects.nodes);
}
