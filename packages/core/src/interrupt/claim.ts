import type { InterruptStore } from "./store.js";
import type { InterruptRequest } from "./types.js";

/**
 * Claim the right to act on a resolved approval, through the store's
 * {@link InterruptStore.claimResume}.
 *
 * @param store - The store that holds the approval.
 * @param interrupt_id - The approval's id.
 * @returns `true` when this caller may run the approved tool or resume the
 *   run, `false` when another runtime has already claimed it. A store with no
 *   `claimResume` always answers `true`, as before.
 */
export function claimApproval(store: InterruptStore, interrupt_id: string): Promise<boolean> {
  return store.claimResume ? store.claimResume(interrupt_id) : Promise.resolve(true);
}

/**
 * The approval every runtime claims to resume one paused turn.
 *
 * A turn with several gated calls has one approval per call, and each can be
 * resolved on a different runtime. Claiming the approval just resolved would
 * let each of them win its own claim and replay the turn twice. Claiming the
 * same approval everywhere, the earliest decided one asked for since the
 * pause, makes the store's once-only claim cover the whole turn.
 *
 * @param records - The session's approvals, as the store lists them.
 * @param paused_at - When the turn paused.
 * @param resolved - The approval whose resolution started this resume.
 * @returns The id to pass to {@link claimApproval}; `resolved`'s own when nothing earlier is decided.
 */
export function turnClaimId(records: InterruptRequest[], paused_at: Date, resolved: InterruptRequest): string {
  const decided = records
    .filter((r) => r.session_id === resolved.session_id && r.status !== "pending" && r.requested_at.getTime() >= paused_at.getTime())
    .sort((a, b) => a.requested_at.getTime() - b.requested_at.getTime() || a.interrupt_id.localeCompare(b.interrupt_id));
  return decided[0]?.interrupt_id ?? resolved.interrupt_id;
}
