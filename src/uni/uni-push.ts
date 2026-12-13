import { UniFeedSource } from "@prisma/client";
import { toWallTime, weekdayOf } from "../common/zoned-time";
import { PushPayload } from "../push/push.service";
import { UNI_TIME_ZONE } from "./uni.constants";

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const MAX_LISTED_TITLES = 2;

export const SOURCE_LABEL: Record<UniFeedSource, string> = { CAMPUS: "C@MPUS", ILIAS: "ILIAS" };

export type PushDeadline = { abbreviation: string | null; dueAt: Date; title: string };

const pad = (value: number) => String(value).padStart(2, "0");

/** "So 23:59", on the clock of the university. */
export function dueLabel(dueAt: Date): string {
  const wall = toWallTime(dueAt, UNI_TIME_ZONE);
  return `${WEEKDAYS[weekdayOf(dueAt, UNI_TIME_ZONE) - 1]} ${pad(wall.hour)}:${pad(wall.minute)}`;
}

/** One deadline reads "Blatt 6, KTA, So 23:59", several are counted and the first ones named. */
export function newDeadlinesPush(deadlines: PushDeadline[]): PushPayload {
  const data = { module: "uni" } as const;

  if (deadlines.length === 1) {
    const [deadline] = deadlines;
    const parts = [deadline.title, deadline.abbreviation, dueLabel(deadline.dueAt)].filter(Boolean);

    return { body: parts.join(", "), data, title: "Neue Abgabe" };
  }

  const names = deadlines.slice(0, MAX_LISTED_TITLES).map((deadline) => deadline.title);
  const rest = deadlines.length - names.length;

  return { body: rest > 0 ? `${names.join(", ")} und ${rest} weitere` : names.join(" und "), data, title: `${deadlines.length} neue Abgaben` };
}

/** Sent once when a feed has failed for more than a day. */
export function syncProblemPush(source: UniFeedSource): PushPayload {
  return { body: `${SOURCE_LABEL[source]} ist seit gestern nicht erreichbar`, data: { module: "uni" }, title: "Uni Sync klappt nicht" };
}
