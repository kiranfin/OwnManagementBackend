import { HttpException, HttpStatus, Injectable } from "@nestjs/common";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_TRIES_PER_WINDOW = 20;
/** Above this many tracked addresses the expired windows are dropped, so the map cannot grow without bound. */
const PRUNE_ABOVE = 1000;

/**
 * Limits how often one IP may try a public route, so codes and passwords cannot be guessed. Every module that provides
 * it gets counters of its own. In memory on purpose: one backend instance, and a restart only gives an attacker a fresh
 * window.
 */
@Injectable()
export class IpRateLimit {
  private readonly windows = new Map<string, { start: number; tries: number }>();

  /** Counts one try and throws 429 from the 21st try within ten minutes. */
  consume(ip: string): void {
    const now = Date.now();
    const current = this.windows.get(ip);
    const window = current && now - current.start < WINDOW_MS ? current : { start: now, tries: 0 };

    window.tries += 1;
    this.windows.set(ip, window);
    if (this.windows.size > PRUNE_ABOVE) this.prune(now);

    if (window.tries > MAX_TRIES_PER_WINDOW) {
      throw new HttpException("Zu viele Versuche, probier es in ein paar Minuten noch einmal", HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private prune(now: number): void {
    for (const [ip, window] of this.windows) if (now - window.start >= WINDOW_MS) this.windows.delete(ip);
  }
}
