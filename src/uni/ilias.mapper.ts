import { ALL_DAY_DEADLINE_HOUR, ALL_DAY_DEADLINE_MINUTE } from "./uni.constants";
import { IcsEvent, icsTimeToDate, localInstant } from "./ics.parser";

export type IliasEntryKind = "DEADLINE" | "POSSIBLE_DEADLINE" | "COURSE_BOUNDS" | "REGISTRATION" | "SESSION" | "OTHER";

/** One entry of the ILIAS feed. `title` has the ILIAS suffix such as `(Abgabetermin)` cut off. */
export type IliasEntry = {
  allDay: boolean;
  /** Moment a deadline is due (kinds `DEADLINE` and `POSSIBLE_DEADLINE`), otherwise `null`. */
  dueAt: Date | null;
  endAt: Date;
  kind: IliasEntryKind;
  /** `<type>:<id>` of the ILIAS object, for example `exc:4663205`. */
  objectKey: string;
  objectType: string;
  refId: string;
  /** ILIAS exports a relative deadline (days after the start of the course) with a date in 1970, it has no real due date. */
  relative: boolean;
  startAt: Date;
  /** The cut off ILIAS suffix, for example `Beginn der Anmeldung`, `null` if there was none. */
  suffix: string | null;
  title: string;
  uid: string;
};

const OBJECT_URL = /\/go\/([a-z]+)\/(\d+)/i;
const SUFFIX = /\s*\((Abgabetermin|Kurs startet|Kurs endet|Beginn der Anmeldung|Ende der Anmeldung)\)\s*$/i;
const POSSIBLE_DEADLINE = /abgabe|deadline|einreich/i;
const FIRST_REAL_YEAR = 2000;

const KIND_BY_SUFFIX: Record<string, IliasEntryKind> = {
  "abgabetermin": "DEADLINE",
  "beginn der anmeldung": "REGISTRATION",
  "ende der anmeldung": "REGISTRATION",
  "kurs endet": "COURSE_BOUNDS",
  "kurs startet": "COURSE_BOUNDS"
};

function kindOf(suffix: string | undefined, objectType: string, title: string): IliasEntryKind {
  if (suffix) return KIND_BY_SUFFIX[suffix.toLowerCase()];
  if (objectType === "sess") return "SESSION";

  return POSSIBLE_DEADLINE.test(title) ? "POSSIBLE_DEADLINE" : "OTHER";
}

/** An all day deadline is due at the end of that day, a timed one at its start. */
function dueAtOf(event: IcsEvent): Date {
  return event.start.allDay ? localInstant(event.start.day, ALL_DAY_DEADLINE_HOUR, ALL_DAY_DEADLINE_MINUTE) : event.start.at;
}

/** Sorts an ILIAS entry into its kind. Returns `null` for an entry without a `/go/<type>/<id>` link, which cannot be assigned. */
export function classifyIliasEvent(event: IcsEvent): IliasEntry | null {
  const link = OBJECT_URL.exec(event.url ?? "");
  if (!link) return null;

  const objectType = link[1].toLowerCase();
  const suffix = SUFFIX.exec(event.summary)?.[1];
  const kind = kindOf(suffix, objectType, event.summary);
  const isDeadline = kind === "DEADLINE" || kind === "POSSIBLE_DEADLINE";
  const dueAt = isDeadline ? dueAtOf(event) : null;
  const startAt = icsTimeToDate(event.start);

  return {
    allDay: event.start.allDay,
    dueAt,
    endAt: event.end ? icsTimeToDate(event.end) : startAt,
    kind,
    objectKey: `${objectType}:${link[2]}`,
    objectType,
    refId: link[2],
    relative: dueAt !== null && dueAt.getUTCFullYear() < FIRST_REAL_YEAR,
    startAt,
    suffix: suffix ?? null,
    title: event.summary.replace(SUFFIX, "").trim() || event.summary.trim(),
    uid: event.uid
  };
}
