import { Prisma } from "@prisma/client";
import { CampusEvent } from "./campus.mapper";
import { planCourses } from "./uni-campus.courses";
import { diffEvents } from "./uni-event-diff";
import { EventRow, eventChanged, keepEdits, loadStoredEvents, StoredEvent, writeEventDiff } from "./uni-event-store";

const NEW_COURSE_PREFIX = "new:";

/**
 * Writes the C@MPUS feed: creates the courses it mentions, then adds, updates and removes dates. Dates that lie in
 * the past stay even when the feed forgets them (see `diffEvents`).
 */
export async function syncCampusEvents(tx: Prisma.TransactionClient, userId: string, events: CampusEvent[], now: Date): Promise<void> {
  const courses = await tx.uniCourse.findMany({ select: { archivedAt: true, campusId: true, id: true, mergedCampusIds: true, mergedNormTitles: true, normTitle: true }, where: { userId } });
  const plan = planCourses(events, courses);
  // A deleted course stays as a hidden row, so its dates are not written again.
  const hidden = new Set(courses.filter((course) => course.archivedAt).map((course) => course.id));
  const createdIds: string[] = [];

  for (const course of plan.create) {
    const created = await tx.uniCourse.create({ data: { ...course, userId }, select: { id: true } });
    createdIds.push(created.id);
  }

  const courseIdOf = (uid: string): string | null => {
    const key = plan.keyOf.get(uid);
    if (!key) return null;

    return key.startsWith(NEW_COURSE_PREFIX) ? createdIds[Number(key.slice(NEW_COURSE_PREFIX.length))] : key;
  };

  const visible = events.filter((event) => !hidden.has(plan.keyOf.get(event.uid) ?? ""));
  const rows: EventRow[] = visible.map((event) => ({
    courseId: courseIdOf(event.uid),
    endAt: event.endAt,
    groupName: event.groupName,
    iliasObject: null,
    kind: event.kind,
    location: event.location,
    possibleDeadline: false,
    source: "CAMPUS",
    startAt: event.startAt,
    title: event.title,
    uid: event.uid
  }));

  const stored = await loadStoredEvents(tx, userId, "CAMPUS");
  await writeEventDiff(tx, userId, diffEvents<EventRow, StoredEvent>(stored, keepEdits(rows, stored), eventChanged, now));
}
