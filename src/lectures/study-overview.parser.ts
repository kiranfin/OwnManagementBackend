import { STUDY_DATE_PATTERN, STUDY_OVERVIEW_VERSION } from "./lectures.constants";
import { StudyError } from "./study-error";

export type StudyLectureData = {
  date: string | null;
  number: number;
  position: number;
  readAt: Date | null;
  readingMinutes: number | null;
  remoteId: string;
  title: string;
};

export type StudySubjectData = { examDate: string | null; lectures: StudyLectureData[]; position: number; remoteId: string; title: string };

export type StudyOverview = { dropped: number; progressAt: Date | null; subjects: StudySubjectData[] };

const MAX_ID_LENGTH = 100;
const MAX_TITLE_LENGTH = 300;
const MAX_NUMBER = 100_000;

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown, max: number): string | null => (typeof value === "string" && value.trim() && value.length <= max ? value.trim() : null);

const count = (value: unknown, min: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= MAX_NUMBER;

const isDay = (value: unknown): value is string =>
  typeof value === "string" && STUDY_DATE_PATTERN.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value;

/** A time in milliseconds, null stays null, anything else is undefined. */
function instant(value: unknown): Date | null | undefined {
  if (value === null) return null;
  const date = typeof value === "number" && value > 0 ? new Date(value) : null;

  return date && !Number.isNaN(date.getTime()) ? date : undefined;
}

/** null when a field is missing or wrong. */
function parseLecture(raw: unknown): StudyLectureData | null {
  if (!isObject(raw)) return null;

  const remoteId = text(raw.id, MAX_ID_LENGTH);
  const title = text(raw.title, MAX_TITLE_LENGTH);
  const readAt = instant(raw.readAt);
  const { date, number, position, readingMinutes } = raw;

  if (!remoteId || !title || readAt === undefined || !count(number, 0)) return null;
  if (date !== null && !isDay(date)) return null;
  if (readingMinutes !== null && !count(readingMinutes, 0)) return null;
  if (typeof position !== "number" || !(position >= 0 && position <= 1)) return null;

  return { date, number, position, readAt, readingMinutes, remoteId, title };
}

/** Keeps the first entry of every id, a second one would break the unique keys of the database. */
function uniqueById<T extends { remoteId: string }>(items: T[]): T[] {
  return [...new Map(items.reverse().map((item) => [item.remoteId, item])).values()].reverse();
}

/** A broken subject fails the whole answer: leaving it out would delete it together with the choices of the user. */
function parseSubject(raw: unknown, position: number): StudySubjectData & { dropped: number } {
  if (!isObject(raw) || !Array.isArray(raw.lectures)) throw new StudyError("invalid");

  const remoteId = text(raw.id, MAX_ID_LENGTH);
  const title = text(raw.title, MAX_TITLE_LENGTH);
  if (!remoteId || !title) throw new StudyError("invalid");

  const lectures = uniqueById(raw.lectures.map(parseLecture).filter((lecture) => lecture !== null));

  return { dropped: raw.lectures.length - lectures.length, examDate: isDay(raw.examDate) ? raw.examDate : null, lectures, position, remoteId, title };
}

function parseJson(body: string): Fields {
  let value: unknown;

  try {
    value = JSON.parse(body);
  } catch {
    throw new StudyError("invalid");
  }

  if (!isObject(value)) throw new StudyError("invalid");
  return value;
}

/** Checks the answer of `GET /api/overview` by hand. Unknown fields are ignored, a broken lecture is left out. */
export function parseStudyOverview(body: string): StudyOverview {
  const answer = parseJson(body);
  if (!count(answer.version, 1)) throw new StudyError("invalid");
  if (answer.version > STUDY_OVERVIEW_VERSION) throw new StudyError("outdated");

  const progressAt = instant(answer.progressAt);
  if (progressAt === undefined || !Array.isArray(answer.subjects)) throw new StudyError("invalid");

  const parsed = answer.subjects.map(parseSubject);
  const subjects = uniqueById(parsed.map(({ examDate, lectures, position, remoteId, title }) => ({ examDate, lectures, position, remoteId, title })));
  const dropped = parsed.reduce((sum, subject) => sum + subject.dropped, parsed.length - subjects.length);

  return { dropped, progressAt, subjects };
}
