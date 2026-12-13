import { BadRequestException } from "@nestjs/common";
import { RecurrenceType } from "@prisma/client";
import { addDays, addMonths, dayOfMonth, weekdayOf } from "./zoned-time";

const INTERVAL_REQUIRED_MESSAGE = "interval is required for CUSTOM_INTERVAL recurrence";
const WEEKDAYS_ONLY_WEEKLY_MESSAGE = "weekdays are only allowed for WEEKLY recurrence";
const WEEKDAY_RANGE_MESSAGE = "weekdays must be numbers from 1 (Monday) to 7 (Sunday)";
const DAYS_PER_WEEK = 7;
const MONTHS_PER_YEAR = 12;

/** A repeat rule. `weekdays` (1 = Monday) only applies to WEEKLY, `anchorDay` keeps month steps on the original day. */
export type RecurrenceRule = {
  anchorDay?: number | null;
  interval?: number | null;
  type: RecurrenceType;
  weekdays?: number[];
};

export function validateInterval(type: RecurrenceType, interval?: number | null): void {
  if (type === RecurrenceType.CUSTOM_INTERVAL && (!interval || interval <= 0)) {
    throw new BadRequestException(INTERVAL_REQUIRED_MESSAGE);
  }
}

/** Checks the weekday set and returns it sorted without duplicates. */
export function normalizeWeekdays(type: RecurrenceType, weekdays: number[] = []): number[] {
  if (weekdays.length === 0) return [];
  if (type !== RecurrenceType.WEEKLY) throw new BadRequestException(WEEKDAYS_ONLY_WEEKLY_MESSAGE);
  if (weekdays.some((day) => !Number.isInteger(day) || day < 1 || day > DAYS_PER_WEEK)) {
    throw new BadRequestException(WEEKDAY_RANGE_MESSAGE);
  }

  return [...new Set(weekdays)].sort((a, b) => a - b);
}

function nextWeekday(from: Date, weekdays: number[], timeZone: string): Date {
  const current = weekdayOf(from, timeZone);

  for (let offset = 1; offset <= DAYS_PER_WEEK; offset++) {
    if (weekdays.includes(((current + offset - 1) % DAYS_PER_WEEK) + 1)) return addDays(from, offset, timeZone);
  }

  return addDays(from, DAYS_PER_WEEK, timeZone);
}

/** One step of the rule after `from`. */
export function stepRecurrence(from: Date, rule: RecurrenceRule, timeZone: string): Date {
  const anchorDay = rule.anchorDay ?? dayOfMonth(from, timeZone);

  switch (rule.type) {
    case RecurrenceType.DAILY:
      return addDays(from, 1, timeZone);
    case RecurrenceType.WEEKLY:
      return rule.weekdays?.length ? nextWeekday(from, rule.weekdays, timeZone) : addDays(from, DAYS_PER_WEEK, timeZone);
    case RecurrenceType.MONTHLY:
      return addMonths(from, 1, timeZone, anchorDay);
    case RecurrenceType.YEARLY:
      return addMonths(from, MONTHS_PER_YEAR, timeZone, anchorDay);
    case RecurrenceType.CUSTOM_INTERVAL:
      validateInterval(rule.type, rule.interval);
      return addDays(from, rule.interval as number, timeZone);
  }
}

/** The first date of the rule after `after`, counting from `scheduled` (or `after` when there is none) and skipping every missed date. */
export function nextOccurrenceAfter(scheduled: Date | null, rule: RecurrenceRule, after: Date, timeZone: string): Date {
  let next = stepRecurrence(scheduled ?? after, rule, timeZone);

  while (next <= after) {
    next = stepRecurrence(next, rule, timeZone);
  }

  return next;
}
