import type { InboxDedupeConfig } from "./types.js";

/** Default window in which a redelivered message is recognised: ten minutes. */
export const DEFAULT_DEDUPE_TTL_MS = 10 * 60_000;

/** Default cap on remembered message ids. */
export const DEFAULT_DEDUPE_MAX_ENTRIES = 10_000;

/**
 * Bounded, time-limited memory of recently accepted inbound messages.
 *
 * Telegram, Slack and WhatsApp redeliver a webhook until it is
 * acknowledged, so the same platform message can reach the inbox twice.
 * Entries expire after `ttlMs` and the oldest are evicted once
 * `maxEntries` is reached, so memory stays flat on a long-lived inbox.
 *
 * A `Map` preserves insertion order, so the first key is always the
 * oldest and eviction and expiry only ever look at the front.
 */
export class MessageDedupe {
  private readonly seen = new Map<string, number>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly disabled: boolean;

  constructor(config: InboxDedupeConfig | undefined = undefined) {
    this.disabled = config !== undefined && "disabled" in config && config.disabled;
    const tuning = config !== undefined && !("disabled" in config) ? config : {};
    this.ttlMs = positiveOr(tuning.ttlMs, DEFAULT_DEDUPE_TTL_MS);
    this.maxEntries = positiveOr(tuning.maxEntries, DEFAULT_DEDUPE_MAX_ENTRIES);
  }

  /** True when `key` was recorded within the TTL. Does not record it. */
  has(key: string, now: number = Date.now()): boolean {
    if (this.disabled) return false;
    const at = this.seen.get(key);
    if (at === undefined) return false;
    if (now - at >= this.ttlMs) {
      this.seen.delete(key);
      return false;
    }
    return true;
  }

  /** Remember `key`, expiring stale entries and evicting the oldest past the cap. */
  add(key: string, now: number = Date.now()): void {
    if (this.disabled) return;
    this.seen.delete(key);
    this.seen.set(key, now);
    this.prune(now);
  }

  /** Number of remembered keys. Exposed for tests and introspection. */
  get size(): number {
    return this.seen.size;
  }

  private prune(now: number): void {
    for (const [key, at] of this.seen) {
      if (now - at < this.ttlMs && this.seen.size <= this.maxEntries) break;
      this.seen.delete(key);
    }
  }
}

function positiveOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}
