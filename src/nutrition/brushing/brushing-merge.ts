/** A typed entry this close to a session of the brush describes the same brushing. */
export const MANUAL_MATCH_MS = 15 * 60_000;

/**
 * True when a repeated write has to replace the stored session: the brush can report a session again after
 * it went on. A deleted session stays deleted.
 */
export function shouldExtend(stored: { deletedAt: Date | null; durationSec: number }, incoming: { durationSec: number }) {
  return stored.deletedAt === null && incoming.durationSec > stored.durationSec;
}

/** The typed entry a session of the brush replaces: the closest one within `MANUAL_MATCH_MS`. */
export function replacedManual<T extends { startedAt: Date }>(manuals: T[], startedAt: Date): T | null {
  const distance = (entry: T) => Math.abs(entry.startedAt.getTime() - startedAt.getTime());
  const near = manuals.filter((entry) => distance(entry) <= MANUAL_MATCH_MS);
  return near.sort((a, b) => distance(a) - distance(b))[0] ?? null;
}
