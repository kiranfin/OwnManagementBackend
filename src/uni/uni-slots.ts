import { UniEventKind } from "@prisma/client";
import { toWallTime, weekdayOf } from "../common/zoned-time";
import { UNI_TIME_ZONE } from "./uni.constants";

export type SlotEvent = { endAt: Date; groupName: string | null; kind: UniEventKind; location: string | null; startAt: Date };

/** A weekly appointment of a course, derived from its dated events. */
export type WeeklySlot = {
  endTime: string;
  everyWeeks: 1 | 2;
  groupName: string | null;
  kind: UniEventKind;
  room: string | null;
  startTime: string;
  /** 1 = Monday to 7 = Sunday. */
  weekday: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Dates that are at least this many days apart, at their closest, make a biweekly slot (holidays only widen gaps). */
const BIWEEKLY_MIN_GAP_DAYS = 12;

const pad = (value: number) => String(value).padStart(2, "0");

function clock(date: Date): string {
  const wall = toWallTime(date, UNI_TIME_ZONE);
  return `${pad(wall.hour)}:${pad(wall.minute)}`;
}

function dayNumber(date: Date): number {
  const wall = toWallTime(date, UNI_TIME_ZONE);
  return Math.round(Date.UTC(wall.year, wall.month - 1, wall.day) / DAY_MS);
}

function everyWeeks(dates: Date[]): 1 | 2 {
  const days = [...new Set(dates.map(dayNumber))].sort((a, b) => a - b);
  const gaps = days.slice(1).map((day, index) => day - days[index]);

  return gaps.length > 0 && Math.min(...gaps) >= BIWEEKLY_MIN_GAP_DAYS ? 2 : 1;
}

/**
 * Groups the dates of a course by kind, weekday, time and room. C@MPUS lists every date on its own, so the rhythm
 * ("every second week") comes from the closest gap between the dates of a group.
 */
export function weeklySlots(events: SlotEvent[]): WeeklySlot[] {
  const groups = new Map<string, { slot: Omit<WeeklySlot, "everyWeeks">; starts: Date[] }>();

  for (const event of events) {
    const slot = {
      endTime: clock(event.endAt),
      groupName: event.groupName,
      kind: event.kind,
      room: event.location,
      startTime: clock(event.startAt),
      weekday: weekdayOf(event.startAt, UNI_TIME_ZONE)
    };
    const key = [slot.kind, slot.weekday, slot.startTime, slot.endTime, slot.room].join("|");
    const group = groups.get(key);

    if (group) group.starts.push(event.startAt);
    else groups.set(key, { slot, starts: [event.startAt] });
  }

  return [...groups.values()]
    .map(({ slot, starts }) => ({ ...slot, everyWeeks: everyWeeks(starts) }))
    .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));
}
