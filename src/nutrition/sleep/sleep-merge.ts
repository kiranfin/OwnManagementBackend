import { SleepSource } from "@prisma/client";

/** The parts of a stored or incoming night that decide who wins. */
export type NightClaim = { clientId: string; corrected: boolean; ignored: boolean; source: SleepSource };

const MAX_SPAN_MIN = 20 * 60;
const MS_PER_MIN = 60_000;
const MS_PER_DAY = 86_400_000;

/**
 * Whether an incoming night replaces the stored one.
 * A night the user corrected or ignored is never replaced by an estimate, a Health Connect night is not
 * replaced by a phone estimate, and a replayed outbox write (same clientId) changes nothing.
 */
export function shouldWriteNight(existing: NightClaim | null, incoming: NightClaim) {
  if (!existing) return true;
  if (incoming.corrected || incoming.ignored) return true;
  if (existing.corrected || existing.ignored) return false;
  if (existing.clientId === incoming.clientId) return false;
  return !(existing.source === SleepSource.HEALTH_CONNECT && incoming.source === SleepSource.PHONE);
}

/** Why a night cannot be stored, or null when its times and minutes make sense. German, shown in the app. */
export function nightProblem(day: string, night: { asleepMin: number; awakeMin: number; bedAt: Date; wakeAt: Date }) {
  const spanMin = Math.round((night.wakeAt.getTime() - night.bedAt.getTime()) / MS_PER_MIN);
  if (spanMin <= 0) return "Aufwachen muss nach dem Einschlafen liegen";
  if (spanMin > MAX_SPAN_MIN) return "Eine Nacht darf höchstens 20 Stunden dauern";
  if (night.asleepMin + night.awakeMin > spanMin + 1) return "Schlaf und Wachzeit passen nicht in die Nacht";

  const dayStart = Date.parse(`${day}T00:00:00.000Z`);
  const wake = night.wakeAt.getTime();
  // The day is the wake day in the phone's time zone, which is at most a day away from its UTC date.
  if (wake < dayStart - MS_PER_DAY || wake > dayStart + 2 * MS_PER_DAY) return "Die Nacht passt nicht zu diesem Tag";
  return null;
}
