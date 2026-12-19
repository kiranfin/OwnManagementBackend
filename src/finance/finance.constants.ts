const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** A bank is read every 6 hours, a push approval on the phone is asked for only when the bank demands it. */
export const FINTS_SYNC_INTERVAL_MS = 6 * HOUR_MS;

/** Scalable is read every 45 minutes. Every read also resets the 24 hour idle timeout of the CLI session. */
export const SCALABLE_SYNC_INTERVAL_MS = 45 * MINUTE_MS;

/** How often the scheduler looks for connections that are due. */
export const SCHEDULER_TICK_MS = 5 * MINUTE_MS;

/** A manual sync is refused (429) this long after the last attempt. */
export const MANUAL_SYNC_COOLDOWN_MS = 5 * MINUTE_MS;

/** A Scalable login is valid for at most 7 days. */
export const SCALABLE_SESSION_MS = 7 * DAY_MS;

/** The "expires tomorrow" push goes out this long before the Scalable session ends. */
export const REMINDER_LEAD_MS = DAY_MS;

/** The "does not work" push goes out when a connection has failed for this long. */
export const FAILURE_PUSH_AFTER_MS = DAY_MS;

/** A bank dialog waiting for the push approval is forgotten after this long. */
export const FINTS_PENDING_TTL_MS = 5 * MINUTE_MS;

/** A Scalable device login must be completed in the browser within this time. */
export const SCALABLE_LOGIN_TTL_MS = 10 * MINUTE_MS;

/** Longest time one `sc` call may take. */
export const SC_TIMEOUT_MS = 30 * 1000;

/** Bookings fetched when a bank is connected, and on every later sync (the hash drops what is known). */
export const FINTS_FIRST_IMPORT_DAYS = 90;
export const FINTS_REFRESH_DAYS = 14;

export const FINANCE_ENCRYPTION_KEY_BYTES = 32;

/** Longest history a chart can ask for (1J). */
export const SNAPSHOT_HISTORY_DAYS = 370;
