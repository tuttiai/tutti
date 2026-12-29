const MS_PER_DAY = 86_400_000;

/** UTC day number (days since the epoch) containing `ms`. */
function dayOf(ms: number): number {
  return Math.floor(ms / MS_PER_DAY);
}

/**
 * Running cost per UTC day for {@link InMemoryRunCostStore}. A day's total is
 * added to when a run is recorded and is never reduced, so evicting the run's
 * record later leaves the total as it was. Holds one number per day that saw a
 * run, so it grows with days elapsed and not with runs.
 *
 * @internal
 */
export class RunCostDayTotals {
  private readonly days = new Map<number, number>();

  /** Add `cost_usd` to the UTC day containing `startedAtMs`. A NaN time is ignored, as it never matched a cutoff. */
  add(startedAtMs: number, cost_usd: number): void {
    if (Number.isNaN(startedAtMs)) return;
    const day = dayOf(startedAtMs);
    this.days.set(day, (this.days.get(day) ?? 0) + cost_usd);
  }

  /**
   * Total for every UTC day that starts at or after `cutoffMs`. Exact when the
   * cutoff is a UTC midnight, which is what the daily and monthly windows use.
   * Otherwise the cutoff's own day is excluded, because a bucket cannot say
   * which of its runs came before the cutoff; see {@link partialDay}.
   */
  wholeDaysFrom(cutoffMs: number): number {
    const first = dayOf(cutoffMs);
    const firstWhole = first * MS_PER_DAY === cutoffMs ? first : first + 1;
    let total = 0;
    for (const [day, sum] of this.days) {
      if (day >= firstWhole) total += sum;
    }
    return total;
  }

  /**
   * Whether `cutoffMs` falls inside a day rather than on its midnight, and if
   * so whether `startedAtMs` is on that same day. Lets the caller add the
   * retained records of the cutoff's own day to {@link wholeDaysFrom}.
   */
  partialDay(cutoffMs: number, startedAtMs: number): boolean {
    const day = dayOf(cutoffMs);
    return day * MS_PER_DAY !== cutoffMs && dayOf(startedAtMs) === day;
  }

  /** Forget every day. */
  clear(): void {
    this.days.clear();
  }
}
