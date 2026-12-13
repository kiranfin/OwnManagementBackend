import { daysInMonth, fromWallTime, isValidTimeZone } from "../common/zoned-time";
import { UNI_TIME_ZONE } from "./uni.constants";

/** A start or end: an instant, or a whole day (`day` as `YYYY-MM-DD`, the end of an all day event is the day after). */
export type IcsTime = { allDay: false; at: Date } | { allDay: true; day: string };

export type IcsEvent = {
  description: string | null;
  end: IcsTime | null;
  location: string | null;
  start: IcsTime;
  status: string | null;
  summary: string;
  uid: string;
  url: string | null;
};

export type IcsParseResult = {
  events: IcsEvent[];
  /** Events that were broken (no UID, title or readable start) or cut off, so the caller can tell a half read feed. */
  skippedInvalid: number;
  /** Events with an `RRULE`. Neither feed uses them, so they are left out instead of expanded. */
  skippedRecurring: number;
};

type Property = { name: string; params: Map<string, string>; value: string };

const FOLDED_LINE = /\r?\n[ \t]/g;
const LINE_BREAK = /\r?\n/;
const ESCAPE = /\\([,;nN\\])/g;
const DATE = /^(\d{4})(\d{2})(\d{2})$/;
const DATE_TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/;

function unescapeText(value: string): string {
  return value.replace(ESCAPE, (_match, char: string) => (char === "n" || char === "N" ? "\n" : char));
}

/** Splits `NAME;PARAM=x:value` at the first colon outside quotes. */
function parseLine(line: string): Property | null {
  let quoted = false;
  let colon = -1;

  for (let index = 0; index < line.length; index++) {
    if (line[index] === '"') quoted = !quoted;
    else if (line[index] === ":" && !quoted) {
      colon = index;
      break;
    }
  }

  if (colon < 0) return null;

  const [name, ...rawParams] = line.slice(0, colon).split(";");
  const params = new Map<string, string>();

  for (const raw of rawParams) {
    const equals = raw.indexOf("=");
    if (equals > 0) params.set(raw.slice(0, equals).toUpperCase(), raw.slice(equals + 1).replace(/^"|"$/g, ""));
  }

  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

function isRealDay(year: number, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

function parseTime(property: Property | undefined): IcsTime | null {
  if (!property) return null;

  const value = property.value.trim();
  const date = DATE.exec(value);

  if (date) {
    const [year, month, day] = date.slice(1, 4).map(Number);
    return isRealDay(year, month, day) ? { allDay: true, day: `${date[1]}-${date[2]}-${date[3]}` } : null;
  }

  const dateTime = DATE_TIME.exec(value);
  if (!dateTime) return null;

  const [year, month, day, hour, minute, second] = dateTime.slice(1, 7).map(Number);
  if (!isRealDay(year, month, day) || hour > 23 || minute > 59 || second > 59) return null;

  if (dateTime[7] === "Z") return { allDay: false, at: new Date(Date.UTC(year, month - 1, day, hour, minute, second)) };

  const zone = property.params.get("TZID") ?? UNI_TIME_ZONE;
  if (!isValidTimeZone(zone)) return null;

  return { allDay: false, at: fromWallTime({ day, hour, millisecond: 0, minute, month, second, year }, zone) };
}

/** The instant at `hour:minute` on the `UNI_TIME_ZONE` wall clock of a `YYYY-MM-DD` day. */
export function localInstant(day: string, hour: number, minute: number): Date {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  return fromWallTime({ day: dayOfMonth, hour, millisecond: 0, minute, month, second: 0, year }, UNI_TIME_ZONE);
}

/** The instant of a time. A whole day starts at local midnight, so the exclusive end day gives the end of the event. */
export function icsTimeToDate(time: IcsTime): Date {
  return time.allDay ? localInstant(time.day, 0, 0) : time.at;
}

function textOf(property: Property | undefined): string | null {
  return property ? unescapeText(property.value) : null;
}

/** Turns the collected properties of one `VEVENT` into an event, or `null` when it cannot be used. */
function buildEvent(properties: Map<string, Property>): IcsEvent | null {
  const uid = properties.get("UID")?.value.trim();
  const summary = textOf(properties.get("SUMMARY"));
  const start = parseTime(properties.get("DTSTART"));

  if (!uid || !summary || !start) return null;

  return {
    description: textOf(properties.get("DESCRIPTION")),
    end: parseTime(properties.get("DTEND")),
    location: textOf(properties.get("LOCATION")),
    start,
    status: properties.get("STATUS")?.value.trim().toUpperCase() ?? null,
    summary,
    uid,
    url: properties.get("URL")?.value.trim() ?? null
  };
}

/**
 * Reads the events of an iCalendar feed. Only properties that sit directly in a `VEVENT` count, so the `RRULE` lines
 * of a `VTIMEZONE` and the lines of an alarm are ignored.
 */
export function parseIcs(text: string): IcsParseResult {
  const result: IcsParseResult = { events: [], skippedInvalid: 0, skippedRecurring: 0 };
  const open: string[] = [];
  let current: Map<string, Property> | null = null;

  for (const line of text.replace(FOLDED_LINE, "").split(LINE_BREAK)) {
    const property = line ? parseLine(line) : null;
    if (!property) continue;

    if (property.name === "BEGIN") {
      open.push(property.value.trim().toUpperCase());
      if (open[open.length - 1] === "VEVENT") current = new Map();
    } else if (property.name === "END") {
      if (open.pop() === "VEVENT" && current) {
        collect(current, result);
        current = null;
      }
    } else if (current && open[open.length - 1] === "VEVENT" && !current.has(property.name)) {
      current.set(property.name, property);
    }
  }

  if (current) result.skippedInvalid++;

  return result;
}

function collect(properties: Map<string, Property>, result: IcsParseResult): void {
  if (properties.has("RRULE")) {
    result.skippedRecurring++;
    return;
  }

  const event = buildEvent(properties);

  if (event) result.events.push(event);
  else result.skippedInvalid++;
}
