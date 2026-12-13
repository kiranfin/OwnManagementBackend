import { BadRequestException } from "@nestjs/common";
import { RecurrenceType } from "@prisma/client";
import { nextOccurrenceAfter, normalizeWeekdays, validateInterval } from "../common/recurrence";
import { dayOfMonth } from "../common/zoned-time";

/** The fields of a repeating todo that decide when the next occurrence starts. */
export type RepeatingTodo = {
  endAt: Date | null;
  recurrenceAnchorDay: number | null;
  recurrenceInterval: number | null;
  recurrenceType: RecurrenceType;
  recurrenceUntil: Date | null;
  recurrenceWeekdays: number[];
  reminderAt: Date | null;
  startAt: Date;
};

export type OccurrenceDates = { endAt: Date | null; reminderAt: Date | null; startAt: Date };

/**
 * Dates of the occurrence that follows `todo`: the first rule date after the scheduled start that is later than
 * `now` (a late completion skips missed dates). End and reminder keep their distance to the start.
 * Null once the rule ends at `recurrenceUntil`.
 */
export function nextOccurrenceDates(todo: RepeatingTodo, now: Date, timeZone: string): OccurrenceDates | null {
  const startAt = nextOccurrenceAfter(
    todo.startAt,
    {
      anchorDay: todo.recurrenceAnchorDay,
      interval: todo.recurrenceInterval,
      type: todo.recurrenceType,
      weekdays: todo.recurrenceWeekdays
    },
    now,
    timeZone
  );

  if (todo.recurrenceUntil && startAt > todo.recurrenceUntil) return null;

  const keepDistance = (date: Date | null) => (date ? new Date(startAt.getTime() + date.getTime() - todo.startAt.getTime()) : null);

  return { endAt: keepDistance(todo.endAt), reminderAt: keepDistance(todo.reminderAt), startAt };
}

/** Upper bound of "every n days", about ten years. */
export const MAX_RECURRENCE_INTERVAL = 3650;

type RecurrenceFields = {
  recurrenceAnchorDay: number | null;
  recurrenceInterval: number | null;
  recurrenceType: RecurrenceType | null;
  recurrenceUntil: Date | null;
  recurrenceWeekdays: number[];
};

export const NO_RECURRENCE: RecurrenceFields = {
  recurrenceAnchorDay: null,
  recurrenceInterval: null,
  recurrenceType: null,
  recurrenceUntil: null,
  recurrenceWeekdays: []
};

/**
 * Validates the repeat rule of a todo and returns the columns to store. `anchorDay` keeps the month day of an
 * existing series, null takes it from the start date.
 */
export function resolveRecurrence(
  rule: { interval: number | null; type: RecurrenceType | null; until: Date | null; weekdays: number[] },
  startAt: Date | null,
  anchorDay: number | null,
  timeZone: string
): RecurrenceFields {
  if (!rule.type) return NO_RECURRENCE;
  if (!startAt) throw new BadRequestException("A repeating todo needs a start date");

  validateInterval(rule.type, rule.interval);

  return {
    recurrenceAnchorDay: anchorDay ?? dayOfMonth(startAt, timeZone),
    recurrenceInterval: rule.type === RecurrenceType.CUSTOM_INTERVAL ? rule.interval : null,
    recurrenceType: rule.type,
    recurrenceUntil: rule.until,
    recurrenceWeekdays: normalizeWeekdays(rule.type, rule.weekdays)
  };
}

/** The repeat fields of a stored todo, or null when it does not repeat. */
export function toRepeatingTodo(todo: Omit<RepeatingTodo, "recurrenceType" | "startAt"> & { recurrenceType: RecurrenceType | null; startAt: Date | null }): RepeatingTodo | null {
  if (!todo.recurrenceType || !todo.startAt) return null;

  return { ...todo, recurrenceType: todo.recurrenceType, startAt: todo.startAt };
}
