import { Prisma, UniEventKind, UniFeedSource } from "@prisma/client";
import { MANUAL_UID_PREFIX } from "./uni.constants";
import { EventDiff, sameInstant } from "./uni-event-diff";

/** One stored date as the sync sees it. Both feeds write the same table, so they share this shape. */
export type EventRow = {
  courseId: string | null;
  endAt: Date;
  groupName: string | null;
  iliasObject: string | null;
  kind: UniEventKind;
  location: string | null;
  possibleDeadline: boolean;
  source: UniFeedSource;
  startAt: Date;
  title: string;
  uid: string;
};

/** `edited`: the user changed the start, end or place by hand. */
export type StoredEvent = EventRow & { edited: boolean; id: string };

const eventSelect = {
  courseId: true,
  edited: true,
  endAt: true,
  groupName: true,
  iliasObject: true,
  id: true,
  kind: true,
  location: true,
  possibleDeadline: true,
  source: true,
  startAt: true,
  title: true,
  uid: true
} satisfies Prisma.UniEventSelect;

/** All stored dates of one feed, without the ones the user added by hand. */
export function loadStoredEvents(tx: Prisma.TransactionClient, userId: string, source: UniFeedSource): Promise<StoredEvent[]> {
  return tx.uniEvent.findMany({ select: eventSelect, where: { NOT: { uid: { startsWith: MANUAL_UID_PREFIX } }, source, userId } });
}

/** The feed rows with the start, end and place the user edited put back, so the sync does not undo an edit. */
export function keepEdits(rows: EventRow[], stored: StoredEvent[]): EventRow[] {
  const edited = new Map(stored.filter((event) => event.edited).map((event) => [event.uid, event]));

  return rows.map((row) => {
    const own = edited.get(row.uid);
    return own ? { ...row, endAt: own.endAt, location: own.location, startAt: own.startAt } : row;
  });
}

/**
 * Whether the feed changed a stored date. The kind only counts for C@MPUS: an ILIAS session the user promoted to an
 * exam stays one, and `dismissed` is never touched.
 */
export function eventChanged(stored: StoredEvent, next: EventRow): boolean {
  return (
    stored.courseId !== next.courseId ||
    !sameInstant(stored.startAt, next.startAt) ||
    !sameInstant(stored.endAt, next.endAt) ||
    stored.title !== next.title ||
    stored.location !== next.location ||
    stored.groupName !== next.groupName ||
    stored.iliasObject !== next.iliasObject ||
    stored.possibleDeadline !== next.possibleDeadline ||
    (next.source === "CAMPUS" && stored.kind !== next.kind)
  );
}

/** Writes a diff of stored events: batch insert, batch delete, one update per changed date. */
export async function writeEventDiff(tx: Prisma.TransactionClient, userId: string, diff: EventDiff<EventRow>): Promise<void> {
  if (diff.create.length > 0) await tx.uniEvent.createMany({ data: diff.create.map((row) => ({ ...row, userId })), skipDuplicates: true });
  if (diff.remove.length > 0) await tx.uniEvent.deleteMany({ where: { id: { in: diff.remove }, userId } });

  for (const { data, id } of diff.update) {
    const { kind, ...rest } = data;
    await tx.uniEvent.update({ data: data.source === "CAMPUS" ? { ...rest, kind } : rest, where: { id } });
  }
}
