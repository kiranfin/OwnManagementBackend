import { UniReminder } from "@prisma/client";
import { addDays, fromWallTime, toWallTime } from "../common/zoned-time";
import { EVENING_REMINDER_HOUR, UNI_TIME_ZONE } from "./uni.constants";

const HOUR_MS = 60 * 60 * 1000;

export type TodoReminder = { reminderAt: Date | null; reminderEnabled: boolean };

/**
 * When the app reminds about a deadline. `EVENING_BEFORE` is 20:00 on the day before on the wall clock, so it stays
 * at 20:00 across a daylight saving change. The other options are plain offsets.
 */
export function reminderFor(reminder: UniReminder, dueAt: Date): TodoReminder {
  switch (reminder) {
    case "EVENING_BEFORE": {
      const wall = toWallTime(addDays(dueAt, -1, UNI_TIME_ZONE), UNI_TIME_ZONE);

      return {
        reminderAt: fromWallTime({ ...wall, hour: EVENING_REMINDER_HOUR, millisecond: 0, minute: 0, second: 0 }, UNI_TIME_ZONE),
        reminderEnabled: true
      };
    }
    case "DAY_BEFORE":
      return { reminderAt: new Date(dueAt.getTime() - 24 * HOUR_MS), reminderEnabled: true };
    case "THREE_HOURS":
      return { reminderAt: new Date(dueAt.getTime() - 3 * HOUR_MS), reminderEnabled: true };
    case "OFF":
      return { reminderAt: null, reminderEnabled: false };
  }
}
