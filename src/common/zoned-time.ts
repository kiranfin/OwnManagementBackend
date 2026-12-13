/** Calendar math in a named time zone through `Intl`, so a 10:00 routine stays at 10:00 across a daylight saving change. */

type WallTime = { day: number; hour: number; millisecond: number; minute: number; month: number; second: number; year: number };

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);

  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      day: "numeric",
      hour: "numeric",
      hourCycle: "h23",
      minute: "numeric",
      month: "numeric",
      second: "numeric",
      timeZone,
      year: "numeric"
    });
    formatters.set(timeZone, formatter);
  }

  return formatter;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** The wall clock of `date` in the zone. */
export function toWallTime(date: Date, timeZone: string): WallTime {
  const parts: Record<string, number> = {};

  for (const part of formatterFor(timeZone).formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }

  return {
    day: parts.day,
    hour: parts.hour,
    millisecond: date.getUTCMilliseconds(),
    minute: parts.minute,
    month: parts.month,
    second: parts.second,
    year: parts.year
  };
}

function wallAsUtc(wall: WallTime): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second, wall.millisecond);
}

/** The instant whose wall clock in the zone equals `wall`. A time inside a spring gap lands after the gap. */
export function fromWallTime(wall: WallTime, timeZone: string): Date {
  const guess = wallAsUtc(wall);
  const offsetAt = (instant: number) => wallAsUtc(toWallTime(new Date(instant), timeZone)) - instant;
  const first = guess - offsetAt(guess);
  const second = guess - offsetAt(first);

  return new Date(second);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Moves by calendar days and keeps the time of day on the wall clock. */
export function addDays(date: Date, days: number, timeZone: string): Date {
  const wall = toWallTime(date, timeZone);
  const shifted = new Date(Date.UTC(wall.year, wall.month - 1, wall.day + days));

  return fromWallTime(
    { ...wall, day: shifted.getUTCDate(), month: shifted.getUTCMonth() + 1, year: shifted.getUTCFullYear() },
    timeZone
  );
}

/** Moves by calendar months. The day is `anchorDay` (default: the current day) clamped to the length of the target month. */
export function addMonths(date: Date, months: number, timeZone: string, anchorDay?: number): Date {
  const wall = toWallTime(date, timeZone);
  const index = wall.year * 12 + (wall.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;

  return fromWallTime({ ...wall, day: Math.min(anchorDay ?? wall.day, daysInMonth(year, month)), month, year }, timeZone);
}

/** Weekday in the zone, 1 = Monday to 7 = Sunday. */
export function weekdayOf(date: Date, timeZone: string): number {
  const wall = toWallTime(date, timeZone);
  const day = new Date(Date.UTC(wall.year, wall.month - 1, wall.day)).getUTCDay();

  return day === 0 ? 7 : day;
}

/** Day of the month in the zone. */
export function dayOfMonth(date: Date, timeZone: string): number {
  return toWallTime(date, timeZone).day;
}
