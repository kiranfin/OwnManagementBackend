type Entry<T> = { expiresAt: number; value: Promise<T> };

/**
 * In-memory cache for answers of slow outside providers. It keeps the promise, so a second request for the same key
 * while the first is still running waits for it instead of asking again (in-flight dedupe). A failure is dropped at
 * once so the next request tries again. Expired entries are removed on write and the size is capped, the oldest entry
 * goes first.
 */
export class TtlCache<T> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number
  ) {}

  get(key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
    const cached = this.entries.get(key);
    if (cached && cached.expiresAt > now) return cached.value;

    this.prune(now);

    const value = load().catch((error: unknown) => {
      if (this.entries.get(key)?.value === value) this.entries.delete(key);
      throw error;
    });
    this.entries.set(key, { expiresAt: now + this.ttlMs, value });

    return value;
  }

  private prune(now: number) {
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }

    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.entries.delete(oldest.value);
    }
  }
}
