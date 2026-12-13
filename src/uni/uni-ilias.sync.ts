import { Prisma, UniReminder } from "@prisma/client";
import { groupIliasObjects, IliasObject, labelIliasObject } from "./ilias.labels";
import { IliasEntry } from "./ilias.mapper";
import { IliasSuggestion, suggestCourses } from "./ilias.suggest";
import { LOOKBACK_DAYS } from "./uni.constants";
import { IncomingDeadline, loadStoredDeadlines, planDeadlines, writeDeadlinePlan } from "./uni-deadlines.sync";
import { diffEvents } from "./uni-event-diff";
import { EventRow, eventChanged, keepEdits, loadStoredEvents, StoredEvent, writeEventDiff } from "./uni-event-store";

const DAY_MS = 24 * 60 * 60 * 1000;

export type IliasSyncInput = {
  autoAssign: boolean;
  entries: IliasEntry[];
  now: Date;
  reminder: UniReminder;
  userId: string;
};

/** A deadline that became a todo during this sync. */
export type NewDeadline = IncomingDeadline;

type LinkState = { assignedBy: "AUTO" | "USER" | null; courseId: string | null; ignored: boolean };

/** Links to the object keys of the feed: existing ones keep their state, new sure suggestions are assigned when allowed. */
async function syncLinks(
  tx: Prisma.TransactionClient,
  input: IliasSyncInput,
  objects: IliasObject[]
): Promise<Map<string, LinkState>> {
  const { autoAssign, now, userId } = input;
  const [links, courses, campusEvents] = await Promise.all([
    tx.iliasLink.findMany({ where: { userId } }),
    tx.uniCourse.findMany({ select: { id: true, mergedNormTitles: true, normTitle: true }, where: { archivedAt: null, userId } }),
    tx.uniEvent.findMany({ select: { courseId: true, endAt: true, kind: true, startAt: true }, where: { source: "CAMPUS", userId } })
  ]);
  const stored = new Map(links.map((link) => [link.objectKey, link]));
  const assigned = new Map(links.flatMap((link) => (link.courseId && !link.ignored ? [[link.objectKey, link.courseId] as const] : [])));
  // A merged course also answers to the titles of the courses that were merged into it.
  const named = courses.flatMap((course) => [course.normTitle, ...course.mergedNormTitles].map((normTitle) => ({ id: course.id, normTitle })));
  const suggestions = suggestCourses(objects, campusEvents, named, assigned);
  const states = new Map<string, LinkState>(links.map((link) => [link.objectKey, { assignedBy: link.assignedBy, courseId: link.courseId, ignored: link.ignored }]));
  const creates: Prisma.IliasLinkCreateManyInput[] = [];

  for (const object of objects) {
    const suggestion: IliasSuggestion | null = suggestions.get(object.objectKey) ?? null;
    const link = stored.get(object.objectKey);
    const auto = autoAssign && suggestion?.level === "SURE" && link?.assignedBy !== "USER" && !link?.ignored;
    const fields = {
      hasRelativeDeadline: object.entries.some((entry) => entry.relative),
      label: labelIliasObject(object),
      suggestedCourseId: suggestion?.courseId ?? null,
      suggestion: suggestion?.level ?? null
    };
    const assignment = auto ? { assignedBy: "AUTO" as const, courseId: suggestion.courseId } : {};

    if (!link) {
      creates.push({ ...fields, ...assignment, lastSeenAt: now, objectKey: object.objectKey, userId });
      states.set(object.objectKey, { assignedBy: auto ? "AUTO" : null, courseId: auto ? suggestion.courseId : null, ignored: false });
      continue;
    }

    const changed = Object.entries({ ...fields, ...assignment }).some(([key, value]) => link[key as keyof typeof link] !== value);
    if (changed) await tx.iliasLink.update({ data: { ...fields, ...assignment }, where: { id: link.id } });
    if (auto) states.set(object.objectKey, { assignedBy: "AUTO", courseId: suggestion.courseId, ignored: false });
  }

  if (creates.length > 0) await tx.iliasLink.createMany({ data: creates, skipDuplicates: true });
  await tx.iliasLink.updateMany({ data: { lastSeenAt: now }, where: { objectKey: { in: objects.map((object) => object.objectKey) }, userId } });

  return states;
}

/** Everything that is not a deadline is kept as a date: sessions, registration windows, course bounds and possible deadlines. */
function eventRows(entries: IliasEntry[], states: Map<string, LinkState>): EventRow[] {
  return entries
    .filter((entry) => entry.kind !== "DEADLINE" && !entry.relative)
    .map((entry) => ({
      courseId: states.get(entry.objectKey)?.courseId ?? null,
      endAt: entry.endAt,
      groupName: null,
      iliasObject: entry.objectKey,
      kind: "OTHER",
      location: null,
      possibleDeadline: entry.kind === "POSSIBLE_DEADLINE",
      source: "ILIAS",
      startAt: entry.startAt,
      title: entry.suffix ? `${entry.title} (${entry.suffix})` : entry.title,
      uid: entry.uid
    }));
}

/**
 * Writes the ILIAS feed: the objects with their course links, the dates, and the submission deadlines as todos.
 * Only entries that ended at most `LOOKBACK_DAYS` ago are read, the feed goes back to 2018. Returns the deadlines
 * that became new todos.
 */
export async function syncIliasEntries(tx: Prisma.TransactionClient, input: IliasSyncInput): Promise<NewDeadline[]> {
  const { entries, now, reminder, userId } = input;
  const cutoff = new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS);
  const relevant = entries.filter((entry) => entry.relative || entry.endAt >= cutoff);
  const states = await syncLinks(tx, input, groupIliasObjects(relevant));
  const ignoredObjects = new Set([...states].filter(([, state]) => state.ignored).map(([key]) => key));

  const stored = await loadStoredEvents(tx, userId, "ILIAS");
  await writeEventDiff(tx, userId, diffEvents<EventRow, StoredEvent>(stored, keepEdits(eventRows(relevant, states), stored), eventChanged, now));

  const incoming: IncomingDeadline[] = relevant
    .filter((entry) => entry.kind === "DEADLINE" && !entry.relative && entry.dueAt && !ignoredObjects.has(entry.objectKey))
    .map((entry) => ({
      courseId: states.get(entry.objectKey)?.courseId ?? null,
      dueAt: entry.dueAt as Date,
      objectKey: entry.objectKey,
      title: entry.title,
      uid: entry.uid
    }));
  const todos = await loadStoredDeadlines(tx, userId, incoming, cutoff);
  const plan = planDeadlines({ cutoff, ignoredObjects, incoming, now, reminder, stored: todos, userId });
  await writeDeadlinePlan(tx, plan);

  return plan.created;
}
