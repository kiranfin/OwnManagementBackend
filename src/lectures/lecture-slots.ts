import { fromWallTime, toWallTime } from "../common/zoned-time";

/** One lecture date of a course. */
export type LectureDate = { endAt: Date; startAt: Date; uid: string };

export type SlotLecture = { date: string | null; id: string; pinCarries: boolean; pinUid: string | null };

/** A date with its lecture. `endAt` is null when only the day is known (a day from Study without a C@MPUS date). */
export type LectureSlot<L> = { endAt: Date | null; key: string; lecture: (L & { pinned: boolean }) | null; startAt: Date };

type Placement = { index: number; pinned: boolean } | { day: string; index: null; pinned: false };

const dayOf = (date: Date, timeZone: string) => {
  const { day, month, year } = toWallTime(date, timeZone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

function startOfDay(day: string, timeZone: string): Date {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  return fromWallTime({ day: dayOfMonth, hour: 0, millisecond: 0, minute: 0, month, second: 0, year }, timeZone);
}

/** The date of the day no other dated lecture took yet, or the last one of that day. */
function dateOfDay(days: string[], day: string, taken: Set<number>): number | null {
  const ofDay = days.flatMap((other, index) => (other === day ? [index] : []));
  return ofDay.find((index) => !taken.has(index)) ?? ofDay[ofDay.length - 1] ?? null;
}

/**
 * Walks through the lectures with a cursor on the dates. A day from Study wins, then a pin of the user, otherwise the
 * date at the cursor. null means no date is left for the lecture.
 */
function place(lectures: SlotLecture[], dates: LectureDate[], days: string[]): (Placement | null)[] {
  const taken = new Set<number>();
  let cursor = 0;

  const at = (index: number, pinned: boolean): Placement => {
    taken.add(index);
    return { index, pinned };
  };

  return lectures.map((lecture) => {
    if (lecture.date) {
      const day = lecture.date;
      const index = dateOfDay(days, day, taken);
      if (index !== null) {
        cursor = index + 1;
        return at(index, false);
      }

      const next = days.findIndex((other) => other > day);
      cursor = next < 0 ? dates.length : next;
      return { day, index: null, pinned: false };
    }

    const pin = dates.findIndex((date) => date.uid === lecture.pinUid);
    if (pin >= 0) {
      // Without carrying, the following lectures stay where they would be if this one had not moved.
      cursor = lecture.pinCarries ? pin + 1 : cursor + 1;
      return at(pin, true);
    }

    if (cursor >= dates.length) return null;
    return at(cursor++, false);
  });
}

/**
 * Puts the lectures of a subject (sorted by number) onto the lecture dates of its course (sorted by start). Dates
 * after the last taken one stay as empty slots, earlier ones nobody took are left out: there was nothing new that day.
 */
export function assignSlots<L extends SlotLecture>(lectures: L[], dates: LectureDate[], timeZone: string): { slots: LectureSlot<L>[]; undated: L[] } {
  const placements = place(lectures, dates, dates.map((date) => dayOf(date.startAt, timeZone)));
  const slots: LectureSlot<L>[] = [];
  const undated: L[] = [];
  const used = new Set<number>();

  placements.forEach((placement, position) => {
    const lecture = lectures[position];
    if (!placement) return undated.push(lecture);

    const filled = { ...lecture, pinned: placement.pinned };
    if (placement.index === null) {
      return slots.push({ endAt: null, key: `${placement.day}:${lecture.id}`, lecture: filled, startAt: startOfDay(placement.day, timeZone) });
    }

    const { endAt, startAt, uid } = dates[placement.index];
    used.add(placement.index);
    return slots.push({ endAt, key: `${uid}:${lecture.id}`, lecture: filled, startAt });
  });

  const lastTaken = Math.max(0, ...slots.map((slot) => slot.startAt.getTime()));
  dates.forEach(({ endAt, startAt, uid }, index) => {
    if (!used.has(index) && startAt.getTime() > lastTaken) slots.push({ endAt, key: uid, lecture: null, startAt });
  });

  return { slots: slots.sort((a, b) => a.startAt.getTime() - b.startAt.getTime()), undated };
}
