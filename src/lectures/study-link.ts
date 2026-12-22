import { StudyMode } from "@prisma/client";

export type LinkCourse = { id: string; mergedNormTitles: string[]; normTitle: string };

const MIN_NAME_LENGTH = 5;
/** With more lectures than this ahead of the dates so far, counting them onto the dates cannot be right. */
const MAX_LECTURES_AHEAD = 2;

const namesOf = (course: LinkCourse) => [course.normTitle, ...course.mergedNormTitles];

const onlyOne = (courses: LinkCourse[]) => (courses.length === 1 ? courses[0].id : null);

/**
 * The Uni course of a Study subject: the one with the same title, otherwise the one whose title contains it or is
 * contained in it. Anything ambiguous stays unlinked and the app asks.
 */
export function matchCourse(normTitle: string, courses: LinkCourse[]): string | null {
  const exact = courses.filter((course) => namesOf(course).includes(normTitle));
  if (exact.length > 0) return onlyOne(exact);
  if (normTitle.length < MIN_NAME_LENGTH) return null;

  return onlyOne(
    courses.filter((course) =>
      namesOf(course).some((name) => name.length >= MIN_NAME_LENGTH && (name.includes(normTitle) || normTitle.includes(name)))
    )
  );
}

/** How a subject is listed until the user says otherwise. `datesSoFar` counts the lecture dates that have started. */
export function defaultMode(lectureCount: number, datesSoFar: number): StudyMode {
  return lectureCount - datesSoFar > MAX_LECTURES_AHEAD ? "UNDATED" : "DATES";
}
