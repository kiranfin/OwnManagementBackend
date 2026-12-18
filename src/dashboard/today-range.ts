import { addDays, fromWallTime, toWallTime } from "../common/zoned-time";

export type TodayRange = {
  /** YYYY-MM-DD of the day in the time zone. */
  date: string;
  /** Last millisecond of the day. */
  end: Date;
  /** Midnight at the start of the day. */
  start: Date;
};

/** The calendar day of `now` in `timeZone`, never the day of the server's own clock (the Docker image runs in UTC). */
export function todayRange(now: Date, timeZone: string): TodayRange {
  const wall = toWallTime(now, timeZone);
  const start = fromWallTime({ ...wall, hour: 0, millisecond: 0, minute: 0, second: 0 }, timeZone);
  const end = new Date(addDays(start, 1, timeZone).getTime() - 1);
  const month = String(wall.month).padStart(2, "0");
  const day = String(wall.day).padStart(2, "0");

  return { date: `${wall.year}-${month}-${day}`, end, start };
}
