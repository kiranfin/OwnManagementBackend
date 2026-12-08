import { HttpException, HttpStatus } from "@nestjs/common";

/**
 * Counts attempts per key in a sliding window, in memory. Enough for one backend instance and
 * keeps invite codes from being guessed. Not shared between instances.
 */
export class AttemptLimiter {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now
  ) {}

  /** Records an attempt and throws a German 429 when the key is over the limit. */
  consume(key: string): void {
    const cutoff = this.now() - this.windowMs;
    const recent = (this.attempts.get(key) ?? []).filter((time) => time > cutoff);

    if (recent.length >= this.limit) {
      this.attempts.set(key, recent);
      throw new HttpException("Zu viele Versuche. Warte ein paar Minuten.", HttpStatus.TOO_MANY_REQUESTS);
    }

    recent.push(this.now());
    this.attempts.set(key, recent);
    this.prune(cutoff);
  }

  /** Keeps the map from growing with users who never come back. */
  private prune(cutoff: number): void {
    for (const [key, times] of this.attempts) {
      if (times.every((time) => time <= cutoff)) this.attempts.delete(key);
    }
  }
}
