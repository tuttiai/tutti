import type { InterruptStore } from "./store.js";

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
