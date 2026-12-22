export const STUDY_TIMEOUT_MS = 8000;
export const STUDY_MAX_BYTES = 1024 * 1024;
/** Study is asked at most once in this time per user, in between the stored state is current enough. */
export const STUDY_SYNC_COOLDOWN_MS = 15_000;
/** Version of the answer of Study this backend understands. */
export const STUDY_OVERVIEW_VERSION = 1;
export const STUDY_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
