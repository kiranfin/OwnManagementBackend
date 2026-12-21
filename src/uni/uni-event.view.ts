import { UniEventKind, UniFeedSource } from "@prisma/client";
import { UniColor } from "./uni-color";
import { CourseRef } from "./uni-course-refs";

export type EventRecord = {
  courseId: string | null;
  endAt: Date;
  groupName: string | null;
  id: string;
  kind: UniEventKind;
  location: string | null;
  possibleDeadline: boolean;
  source: UniFeedSource;
  startAt: Date;
  title: string;
};

/** A date with the tile of its course and, when ILIAS names it, the topic of that session ("Übung 02"). */
export type EventView = {
  abbreviation: string | null;
  color: UniColor | null;
  courseId: string | null;
  endAt: Date;
  groupName: string | null;
  id: string;
  kind: UniEventKind;
  location: string | null;
  possibleDeadline: boolean;
  source: UniFeedSource;
  startAt: Date;
  title: string;
  topic: string | null;
};

export const topicKey = (courseId: string | null, startAt: Date) => `${courseId ?? ""}|${startAt.getTime()}`;

export function toEventView(event: EventRecord, courses: Map<string, CourseRef>, topics: Map<string, string>): EventView {
  const course = event.courseId ? courses.get(event.courseId) : undefined;

  return {
    abbreviation: course?.abbreviation ?? null,
    color: course?.color ?? null,
    courseId: event.courseId,
    endAt: event.endAt,
    groupName: event.groupName,
    id: event.id,
    kind: event.kind,
    location: event.location,
    possibleDeadline: event.possibleDeadline,
    source: event.source,
    startAt: event.startAt,
    title: event.title,
    topic: topics.get(topicKey(event.courseId, event.startAt)) ?? null
  };
}

export const eventRecordSelect = {
  courseId: true,
  endAt: true,
  groupName: true,
  id: true,
  kind: true,
  location: true,
  possibleDeadline: true,
  source: true,
  startAt: true,
  title: true
} as const;
