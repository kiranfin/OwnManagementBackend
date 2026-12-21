import { Prisma, TodoStatus, UniReminder } from "@prisma/client";
import { UNI_FEED_HOSTS } from "./uni.constants";
import { reminderFor } from "./uni-reminder";

/** Todos imported from ILIAS carry `ilias:<UID>` as their `externalKey`. */
export const DEADLINE_KEY_PREFIX = "ilias:";

export type IncomingDeadline = { courseId: string | null; dueAt: Date; objectKey: string; title: string; uid: string };

export type StoredDeadline = {
  endAt: Date | null;
  externalKey: string | null;
  id: string;
  sourceEditedAt: Date | null;
  sourceMissingAt: Date | null;
  status: TodoStatus;
  title: string;
  uniCourseId: string | null;
  uniObjectKey: string | null;
};

export type DeadlinePlan = {
  create: Prisma.TodoCreateManyInput[];
  /** The incoming deadlines that became new todos, for the push message. */
  created: IncomingDeadline[];
  update: Array<{ data: Prisma.TodoUncheckedUpdateInput; id: string }>;
};

type PlanInput = {
  /** Stored deadlines due before this are not judged: the feed read no longer lists them, so they are not "missing". */
  cutoff: Date;
  ignoredObjects: ReadonlySet<string>;
  incoming: IncomingDeadline[];
  now: Date;
  reminder: UniReminder;
  stored: StoredDeadline[];
  userId: string;
};

/** The ILIAS page of an object (`exc:4663205`), so the todo can link back to it. */
export function iliasLink(objectKey: string): string {
  const [type, id] = objectKey.split(":");
  return `https://${UNI_FEED_HOSTS.ILIAS}/go/${type}/${id}`;
}

/** A reminder in the past is dropped: the app then notifies at the due time instead of never. */
export function reminderData(reminder: UniReminder, dueAt: Date, now: Date) {
  const { reminderAt, reminderEnabled } = reminderFor(reminder, dueAt);
  return { reminderAt: reminderAt && reminderAt > now ? reminderAt : null, reminderEnabled };
}

function updateFor(stored: StoredDeadline, next: IncomingDeadline, input: PlanInput): Prisma.TodoUncheckedUpdateInput {
  const data: Prisma.TodoUncheckedUpdateInput = {};

  // A title or due time the user changed by hand stays, only the course and the missing flag still follow the feed.
  if (!stored.sourceEditedAt && stored.title !== next.title) data.title = next.title;

  if (!stored.sourceEditedAt && stored.endAt?.getTime() !== next.dueAt.getTime()) {
    Object.assign(data, { endAt: next.dueAt, startAt: next.dueAt }, reminderData(input.reminder, next.dueAt, input.now));
  }

  if (stored.uniCourseId !== next.courseId) data.uniCourseId = next.courseId;
  if (stored.uniObjectKey !== next.objectKey) data.uniObjectKey = next.objectKey;
  if (stored.sourceMissingAt) data.sourceMissingAt = null;

  return data;
}

/**
 * Decides what the ILIAS deadlines do to the todos. New deadlines become todos, a changed title or due time updates the
 * todo (never its status, so done stays done, and never a title or time the user edited), and an open todo whose deadline the feed no longer lists is flagged.
 */
export function planDeadlines(input: PlanInput): DeadlinePlan {
  const plan: DeadlinePlan = { create: [], created: [], update: [] };
  const storedByKey = new Map(input.stored.map((todo) => [todo.externalKey, todo]));
  const listed = new Set<string>();

  for (const deadline of input.incoming) {
    const externalKey = `${DEADLINE_KEY_PREFIX}${deadline.uid}`;
    const stored = storedByKey.get(externalKey);
    listed.add(externalKey);

    if (!stored) {
      plan.created.push(deadline);
      plan.create.push({
        area: "UNI",
        description: iliasLink(deadline.objectKey),
        endAt: deadline.dueAt,
        externalKey,
        priorityLane: "UNI_WORK",
        startAt: deadline.dueAt,
        title: deadline.title,
        uniCourseId: deadline.courseId,
        uniObjectKey: deadline.objectKey,
        userId: input.userId,
        ...reminderData(input.reminder, deadline.dueAt, input.now)
      });
      continue;
    }

    const data = updateFor(stored, deadline, input);
    if (Object.keys(data).length > 0) plan.update.push({ data, id: stored.id });
  }

  for (const todo of input.stored) {
    const missing =
      todo.externalKey !== null &&
      !listed.has(todo.externalKey) &&
      todo.status === "OPEN" &&
      !todo.sourceMissingAt &&
      todo.endAt !== null &&
      todo.endAt >= input.cutoff &&
      !input.ignoredObjects.has(todo.uniObjectKey ?? "");

    if (missing) plan.update.push({ data: { sourceMissingAt: input.now }, id: todo.id });
  }

  return plan;
}

/** Loads the todos the plan needs in one query: the ones of the incoming deadlines and the open ones in the feed window. */
export function loadStoredDeadlines(tx: Prisma.TransactionClient, userId: string, incoming: IncomingDeadline[], cutoff: Date): Promise<StoredDeadline[]> {
  return tx.todo.findMany({
    select: { endAt: true, externalKey: true, id: true, sourceEditedAt: true, sourceMissingAt: true, status: true, title: true, uniCourseId: true, uniObjectKey: true },
    where: {
      externalKey: { startsWith: DEADLINE_KEY_PREFIX },
      OR: [{ externalKey: { in: incoming.map((deadline) => `${DEADLINE_KEY_PREFIX}${deadline.uid}`) } }, { endAt: { gte: cutoff }, status: "OPEN" }],
      userId
    }
  });
}

/** Writes a plan: one batch insert and one update per changed todo. */
export async function writeDeadlinePlan(tx: Prisma.TransactionClient, plan: DeadlinePlan): Promise<void> {
  if (plan.create.length > 0) await tx.todo.createMany({ data: plan.create, skipDuplicates: true });

  for (const { data, id } of plan.update) await tx.todo.update({ data, where: { id } });
}
