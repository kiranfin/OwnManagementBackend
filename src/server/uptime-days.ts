import { addDays, toWallTime } from "../common/zoned-time";
import { UptimeDay } from "./server.types";

export const UPTIME_DAYS = 30;
/** Below this share of ok checks a day is red. A single failed check in a day stays below the line. */
const FAIL_BELOW_PERCENT = 99;
/** Above this share of slow checks a day is amber. */
const SLOW_ABOVE_PERCENT = 5;

export type DayCounts = { day: Date; checks: number; okChecks: number; slowChecks: number };

/** The `YYYY-MM-DD` day of a moment in the given time zone, which is also how `ServiceUptimeDay.day` is cut. */
export function dayKey(date: Date, timeZone: string): string {
  const wall = toWallTime(date, timeZone);
  return `${wall.year}-${String(wall.month).padStart(2, "0")}-${String(wall.day).padStart(2, "0")}`;
}

/** The last `UPTIME_DAYS` days, oldest first, summed over all services. Days without checks stay "none". */
export function buildUptimeDays(rows: DayCounts[], now: Date, timeZone: string): UptimeDay[] {
  const byDay = new Map<string, { checks: number; ok: number; slow: number }>();

  for (const row of rows) {
    const key = row.day.toISOString().slice(0, 10);
    const total = byDay.get(key) ?? { checks: 0, ok: 0, slow: 0 };
    total.checks += row.checks;
    total.ok += row.okChecks;
    total.slow += row.slowChecks;
    byDay.set(key, total);
  }

  return Array.from({ length: UPTIME_DAYS }, (_, index) => {
    const day = dayKey(addDays(now, index - (UPTIME_DAYS - 1), timeZone), timeZone);
    const total = byDay.get(day);
    return { day, ...stateOf(total) };
  });
}

function stateOf(total: { checks: number; ok: number; slow: number } | undefined): Pick<UptimeDay, "state" | "uptime"> {
  if (!total || !total.checks) return { state: "none", uptime: null };

  const uptime = Math.round((total.ok / total.checks) * 1000) / 10;
  if (uptime < FAIL_BELOW_PERCENT) return { state: "fail", uptime };
  if (uptime < 100 || (total.slow / total.checks) * 100 > SLOW_ABOVE_PERCENT) return { state: "slow", uptime };
  return { state: "ok", uptime };
}
