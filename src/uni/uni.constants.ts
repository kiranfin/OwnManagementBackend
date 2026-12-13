import { UniFeedSource } from "@prisma/client";

/** Hosts a feed URL may point to. The URL carries the user's token, so no other host is ever contacted. */
export const UNI_FEED_HOSTS = {
  CAMPUS: "campus.uni-stuttgart.de",
  ILIAS: "ilias3.uni-stuttgart.de"
} as const satisfies Record<UniFeedSource, string>;

/** `uid` prefix of dates the user added by hand (exams). The feeds never list them, so the sync must not delete them. */
export const MANUAL_UID_PREFIX = "manual:";

/** Zone of both feeds. Floating times and all day deadlines are read on this clock, whatever `APP_TIME_ZONE` is. */
export const UNI_TIME_ZONE = "Europe/Berlin";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

export const FEED_MAX_BYTES = 2 * 1024 * 1024;
export const FEED_TIMEOUT_MS = 15_000;
export const SYNC_INTERVAL_MS = 4 * HOUR_MS;
export const TICK_MS = 15 * MINUTE_MS;
export const MANUAL_SYNC_COOLDOWN_MS = 5 * MINUTE_MS;
export const FAILURE_PUSH_AFTER_MS = 24 * HOUR_MS;

/** ILIAS keeps entries back to 2018, only entries that ended at most this many days ago are read. */
export const LOOKBACK_DAYS = 14;
/** Deadlines further away than this do not show up on Heute. */
export const TODAY_DEADLINE_DAYS = 14;

/** Clock time an all day deadline is due at, on the `UNI_TIME_ZONE` wall clock. */
export const ALL_DAY_DEADLINE_HOUR = 23;
export const ALL_DAY_DEADLINE_MINUTE = 59;

/** Exams further away than this are not listed as upcoming on Heute. */
export const UPCOMING_EXAM_DAYS = 30;
/** Longest range `GET /api/uni/events` answers. */
export const MAX_EVENT_RANGE_DAYS = 62;
/** Hour of the evening reminder the day before a deadline. */
export const EVENING_REMINDER_HOUR = 20;
