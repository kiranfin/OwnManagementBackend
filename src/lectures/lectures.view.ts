import { StudyLecture, StudyMode, StudySubject, UniCourse } from "@prisma/client";
import { fromWallTime } from "../common/zoned-time";
import { assignSlots, LectureDate, LectureSlot } from "./lecture-slots";
import { StudyErrorCode } from "./study-error";
import { defaultMode } from "./study-link";

export type LectureView = {
  /** Whether the following lectures move along with the pin, false without a pin. */
  carries: boolean;
  /** The day comes from Study, a pin would have no effect. */
  dated: boolean;
  id: string;
  number: number;
  pinned: boolean;
  position: number;
  readAt: Date | null;
  readingMinutes: number | null;
  remoteId: string;
  title: string;
};

export type CourseChip = { abbreviation: string; color: string; id: string; title: string };

export type SubjectView = {
  course: CourseChip | null;
  examAt: Date | null;
  id: string;
  mode: StudyMode;
  needsLink: boolean;
  /** Id of the subject in Study, to open it there. */
  remoteId: string;
  slots: Array<{ endAt: Date | null; key: string; lecture: LectureView | null; startAt: Date }>;
  title: string;
  undated: LectureView[];
};

/** Answer of every route of the module that returns the whole page. The key and the full address are never in it. */
export type LecturesView = {
  connection: {
    hasProgress: boolean;
    host: string;
    lastError: { code: StudyErrorCode; message: string } | null;
    lastSuccessAt: Date | null;
  } | null;
  courses: CourseChip[];
  subjects: SubjectView[];
};

type SubjectInput = {
  course: UniCourse | null;
  dates: LectureDate[];
  examStart: Date | null;
  subject: StudySubject & { lectures: StudyLecture[] };
};

export const courseChip = ({ abbreviation, color, id, title }: UniCourse): CourseChip => ({ abbreviation, color, id, title });

const lectureView = (lecture: StudyLecture, pinned: boolean): LectureView => ({
  carries: pinned && lecture.pinCarries,
  dated: lecture.date !== null,
  id: lecture.id,
  number: lecture.number,
  pinned,
  position: lecture.position,
  readAt: lecture.readAt,
  readingMinutes: lecture.readingMinutes,
  remoteId: lecture.remoteId,
  title: lecture.title
});

const slotView = ({ endAt, key, lecture, startAt }: LectureSlot<StudyLecture>) => ({
  endAt,
  key,
  lecture: lecture && lectureView(lecture, lecture.pinned),
  startAt
});

function examDay(day: string, timeZone: string): Date {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  return fromWallTime({ day: dayOfMonth, hour: 0, millisecond: 0, minute: 0, month, second: 0, year }, timeZone);
}

/** Without a course or without lecture dates a subject is listed without weeks, whatever its mode says. */
export function subjectView({ course, dates, examStart, subject }: SubjectInput, now: Date, timeZone: string): SubjectView {
  const lectures = [...subject.lectures].sort((a, b) => a.number - b.number || a.remoteId.localeCompare(b.remoteId));
  const datesSoFar = dates.filter((date) => date.startAt <= now).length;
  const mode: StudyMode = course && dates.length > 0 ? (subject.mode ?? defaultMode(lectures.length, datesSoFar)) : "UNDATED";
  const { slots, undated } = mode === "DATES" ? assignSlots(lectures, dates, timeZone) : { slots: [], undated: lectures };

  return {
    course: course && courseChip(course),
    examAt: examStart ?? (subject.examDate ? examDay(subject.examDate, timeZone) : null),
    id: subject.id,
    mode,
    needsLink: !course && subject.linkedBy !== "USER",
    remoteId: subject.remoteId,
    slots: slots.map(slotView),
    title: subject.title,
    undated: undated.map((lecture) => lectureView(lecture, false))
  };
}
