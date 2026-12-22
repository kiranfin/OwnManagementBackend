import { fromWallTime, toWallTime } from "../common/zoned-time";

const SUMMER_START_MONTH = 4;
const WINTER_START_MONTH = 10;

/** The semester `now` lies in: April to September or October to March, on the wall clock of the zone. */
export function semesterOf(now: Date, timeZone: string): { from: Date; to: Date } {
  const { month, year } = toWallTime(now, timeZone);
  const summer = month >= SUMMER_START_MONTH && month < WINTER_START_MONTH;
  const startYear = month < SUMMER_START_MONTH ? year - 1 : year;
  const start = (startsIn: number, startMonth: number) =>
    fromWallTime({ day: 1, hour: 0, millisecond: 0, minute: 0, month: startMonth, second: 0, year: startsIn }, timeZone);

  return summer
    ? { from: start(startYear, SUMMER_START_MONTH), to: start(startYear, WINTER_START_MONTH) }
    : { from: start(startYear, WINTER_START_MONTH), to: start(startYear + 1, SUMMER_START_MONTH) };
}
