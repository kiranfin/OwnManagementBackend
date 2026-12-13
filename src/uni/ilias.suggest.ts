import { UniEventKind, UniSuggestion } from "@prisma/client";
import { IliasObject } from "./ilias.labels";
import { IliasEntry } from "./ilias.mapper";
import { normalizeTitle } from "./uni-title";

export type SuggestCourse = { id: string; normTitle: string };
export type SuggestCampusEvent = { courseId: string | null; endAt: Date; kind: UniEventKind; startAt: Date };
export type IliasSuggestion = { courseId: string; level: UniSuggestion };

/** Object key to the course it is assigned to (by the user or by an earlier sure suggestion). */
export type AssignedObjects = ReadonlyMap<string, string>;

const MIN_NAME_LENGTH = 5;
const SEMINAR_WORDS = /seminar|vortrag|präsentation/i;
/** Course and group objects come first, so exercises can lean on the courses that are already known. */
const TYPE_ORDER = ["crs", "sess", "grp", "exc"];

const isDeadline = (entry: IliasEntry) => entry.kind === "DEADLINE" || entry.kind === "POSSIBLE_DEADLINE";
const isMeeting = (entry: IliasEntry) => !entry.allDay && (entry.kind === "SESSION" || entry.kind === "OTHER");

function onlyOne<T>(items: T[]): T | null {
  return items.length === 1 ? items[0] : null;
}

/**
 * The ILIAS course title and the C@MPUS title of the same course contain one another. A merged course is listed once
 * per title it knows, so several hits on the same course id still count as one.
 */
function matchByName(object: IliasObject, courses: SuggestCourse[]): string | null {
  if (object.objectType !== "crs") return null;

  const bounds = object.entries.find((entry) => entry.kind === "COURSE_BOUNDS");
  const name = bounds ? normalizeTitle(bounds.title) : "";
  if (name.length < MIN_NAME_LENGTH) return null;

  const matches = courses.filter(
    (course) => course.normTitle.length >= MIN_NAME_LENGTH && (course.normTitle.includes(name) || name.includes(course.normTitle))
  );

  return onlyOne([...new Set(matches.map((course) => course.id))]);
}

/**
 * Every meeting of the object (sessions and other timed entries, not deadlines or registration windows, those sit at
 * any hour) starts inside a C@MPUS date of one and the same course.
 */
function matchByTime(object: IliasObject, events: SuggestCampusEvent[]): string | null {
  const meetings = object.entries.filter(isMeeting);
  const courseIds = new Set<string>();

  for (const meeting of meetings) {
    const hits = new Set(
      events.filter((event) => event.courseId && event.startAt <= meeting.startAt && meeting.startAt < event.endAt).map((event) => event.courseId)
    );

    if (hits.size !== 1) return null;
    courseIds.add([...hits][0] as string);
  }

  return onlyOne([...courseIds]);
}

function coursesWith(kind: UniEventKind, events: SuggestCampusEvent[]): string[] {
  return [...new Set(events.filter((event) => event.kind === kind && event.courseId).map((event) => event.courseId as string))];
}

function hasAssigned(courseId: string, type: string, assigned: AssignedObjects): boolean {
  return [...assigned].some(([key, assignedCourse]) => assignedCourse === courseId && key.startsWith(`${type}:`));
}

/**
 * Seminar work (paper, talk slides) belongs to the seminar course. When several courses have seminar dates, the ones
 * whose ILIAS course is already known win, because a seminar with sessions only has no deadlines in ILIAS.
 */
function guessByKeyword(object: IliasObject, events: SuggestCampusEvent[], assigned: AssignedObjects): string | null {
  if (!object.entries.some((entry) => isDeadline(entry) && SEMINAR_WORDS.test(entry.title))) return null;

  const seminars = coursesWith("SEMINAR", events);
  const known = seminars.filter((courseId) => hasAssigned(courseId, "crs", assigned));

  return onlyOne(seminars) ?? onlyOne(known);
}

/** The one course with exercises that has no exercise object yet is the likely owner of a new one. */
function guessByElimination(object: IliasObject, events: SuggestCampusEvent[], assigned: AssignedObjects): string | null {
  if (object.objectType !== "exc") return null;

  return onlyOne(coursesWith("EXERCISE", events).filter((courseId) => !hasAssigned(courseId, "exc", assigned)));
}

/**
 * Proposes the course of one ILIAS object: sure by name, sure by time, then guesses by seminar keyword and by
 * elimination. `assigned` holds the other objects that already belong to a course, the object itself is ignored.
 */
export function suggestCourse(
  object: IliasObject,
  campusEvents: SuggestCampusEvent[],
  courses: SuggestCourse[],
  assigned: AssignedObjects
): IliasSuggestion | null {
  const others = new Map([...assigned].filter(([key]) => key !== object.objectKey));
  const sure = matchByName(object, courses) ?? matchByTime(object, campusEvents);
  if (sure) return { courseId: sure, level: "SURE" };

  const guess = guessByKeyword(object, campusEvents, others) ?? guessByElimination(object, campusEvents, others);

  return guess ? { courseId: guess, level: "GUESS" } : null;
}

/**
 * Suggestions for all objects of a sync. Objects are handled by type (courses, sessions, groups, then exercises) and
 * a sure suggestion counts as assigned for the ones after it, whether or not the user has auto assign on. A guess never
 * counts, it is only a hint.
 */
export function suggestCourses(
  objects: IliasObject[],
  campusEvents: SuggestCampusEvent[],
  courses: SuggestCourse[],
  assigned: AssignedObjects
): Map<string, IliasSuggestion | null> {
  const working = new Map(assigned);
  const suggestions = new Map<string, IliasSuggestion | null>();
  const rank = (object: IliasObject) => {
    const index = TYPE_ORDER.indexOf(object.objectType);
    return index < 0 ? TYPE_ORDER.length : index;
  };

  for (const object of [...objects].sort((a, b) => rank(a) - rank(b))) {
    const suggestion = suggestCourse(object, campusEvents, courses, working);
    suggestions.set(object.objectKey, suggestion);
    if (suggestion?.level === "SURE" && !working.has(object.objectKey)) working.set(object.objectKey, suggestion.courseId);
  }

  return suggestions;
}
