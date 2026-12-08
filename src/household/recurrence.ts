import { BadRequestException } from "@nestjs/common";
import { RecurrenceType } from "@prisma/client";

const INTERVAL_REQUIRED_MESSAGE = "interval is required for CUSTOM_INTERVAL recurrence";

export function validateInterval(recurrenceType: RecurrenceType, interval?: number | null): void {
  if (recurrenceType === RecurrenceType.CUSTOM_INTERVAL && (!interval || interval <= 0)) {
    throw new BadRequestException(INTERVAL_REQUIRED_MESSAGE);
  }
}

function calculateNextDueAt(from: Date, recurrenceType: RecurrenceType, interval?: number | null): Date {
  const nextDueAt = new Date(from);

  if (recurrenceType === RecurrenceType.DAILY) {
    nextDueAt.setDate(nextDueAt.getDate() + 1);
    return nextDueAt;
  }

  if (recurrenceType === RecurrenceType.WEEKLY) {
    nextDueAt.setDate(nextDueAt.getDate() + 7);
    return nextDueAt;
  }

  if (recurrenceType === RecurrenceType.MONTHLY) {
    nextDueAt.setMonth(nextDueAt.getMonth() + 1);
    return nextDueAt;
  }

  if (!interval || interval <= 0) {
    throw new BadRequestException(INTERVAL_REQUIRED_MESSAGE);
  }

  nextDueAt.setDate(nextDueAt.getDate() + interval);
  return nextDueAt;
}

/** The next due date after `completedAt`, skipping all dates that already passed. */
export function nextDueAfterCompletion(
  task: { nextDueAt: Date | null; recurrenceType: RecurrenceType; interval: number | null },
  completedAt: Date
): Date {
  let nextDueAt = calculateNextDueAt(task.nextDueAt ?? completedAt, task.recurrenceType, task.interval);

  while (nextDueAt <= completedAt) {
    nextDueAt = calculateNextDueAt(nextDueAt, task.recurrenceType, task.interval);
  }

  return nextDueAt;
}
