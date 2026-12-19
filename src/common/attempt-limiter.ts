/** Counts tries per key inside a sliding window, in memory. For checks a person repeats by hand, such as a password. */
export class AttemptLimiter {
  private readonly tries = new Map<string, number[]>();

  constructor(
    private readonly maxTries: number,
    private readonly windowMs: number
  ) {}

  /** Records one try. Returns false, and records nothing, when the key already used up its tries. */
  take(key: string, now = Date.now()): boolean {
    const recent = (this.tries.get(key) ?? []).filter((at) => now - at < this.windowMs);

    if (recent.length >= this.maxTries) {
      this.tries.set(key, recent);
      return false;
    }

    this.tries.set(key, [...recent, now]);
    return true;
  }

  /** A good answer gives the tries back. */
  reset(key: string): void {
    this.tries.delete(key);
  }
}
