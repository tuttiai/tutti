import type { Skill, SkillCandidate, Trajectory } from "./types.js";

/**
 * Defensive copies for the in-memory store, so a caller holding an object it
 * passed in (or got back) cannot edit stored state, for instance by pushing
 * onto `required_permissions` after approval. The Zod `signature` is shared
 * by reference: schemas are immutable and cannot be structured-cloned.
 */

/** Copy a trajectory, including its dates and tool-call records. */
export function copyTrajectory(t: Trajectory): Trajectory {
  return {
    ...t,
    started_at: new Date(t.started_at),
    ended_at: new Date(t.ended_at),
    tool_calls: t.tool_calls.map((c) => ({ ...c })),
  };
}

/** Copy a candidate, including its arrays and date. */
export function copyCandidate(c: SkillCandidate): SkillCandidate {
  return {
    ...c,
    constituent_tools: [...c.constituent_tools],
    evidence_trajectory_ids: [...c.evidence_trajectory_ids],
    proposed_at: new Date(c.proposed_at),
  };
}

/** Copy a skill, including its arrays and dates. */
export function copySkill(s: Skill): Skill {
  return {
    ...copyCandidate(s),
    status: s.status,
    reviewed_at: new Date(s.reviewed_at),
    is_destructive: s.is_destructive,
    required_permissions: [...s.required_permissions],
    ...(s.reviewed_by !== undefined ? { reviewed_by: s.reviewed_by } : {}),
    ...(s.system_prompt !== undefined ? { system_prompt: s.system_prompt } : {}),
  };
}
