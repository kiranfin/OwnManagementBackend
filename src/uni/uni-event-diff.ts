export type EventDiff<Incoming, Existing> = {
  create: Incoming[];
  /** Ids of stored future events that the feed no longer lists. */
  remove: string[];
  update: Array<{ data: Incoming; id: string }>;
};

/**
 * Compares the stored events of one feed with what the feed lists now, matched by `uid`. An event that disappeared is
 * only removed while it lies in the future: past dates stay as history even when the feed forgets them.
 */
export function diffEvents<Incoming extends { startAt: Date; uid: string }, Existing extends Incoming & { id: string }>(
  existing: Existing[],
  incoming: Incoming[],
  changed: (stored: Existing, next: Incoming) => boolean,
  now: Date
): EventDiff<Incoming, Existing> {
  const stored = new Map(existing.map((event) => [event.uid, event]));
  const listed = new Set(incoming.map((event) => event.uid));
  const diff: EventDiff<Incoming, Existing> = { create: [], remove: [], update: [] };

  for (const event of incoming) {
    const previous = stored.get(event.uid);

    if (!previous) diff.create.push(event);
    else if (changed(previous, event)) diff.update.push({ data: event, id: previous.id });
  }

  for (const event of existing) {
    if (!listed.has(event.uid) && event.startAt > now) diff.remove.push(event.id);
  }

  return diff;
}

/** `true` when the two dates are the same instant, also when both are missing. */
export const sameInstant = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);
