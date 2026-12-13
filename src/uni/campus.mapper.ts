import { UniEventKind } from "@prisma/client";
import { IcsEvent, icsTimeToDate } from "./ics.parser";
import { normalizeTitle } from "./uni-title";

/** One C@MPUS date, ready to store. `campusId` is the stable course id of the feed (`pStpSpNr`). */
export type CampusEvent = {
  campusId: string | null;
  endAt: Date;
  groupName: string | null;
  kind: UniEventKind;
  location: string | null;
  normTitle: string;
  startAt: Date;
  status: string | null;
  title: string;
  uid: string;
};

const SUMMARY = /^(.*?)\s+(VO|UE|SE|FA|PR|PS|TU|KO)\s*,\s*(.*)$/;
const EXAM_MARKER = /\s*\(\s*Prüfung\s*\)/i;
const LINE_BREAKS = /\s*\n\s*/g;
const COURSE_ID = /pStpSpNr=(\d+)/;
const EXAM_DESCRIPTION = /Prüfungstermin/i;

const EXAM_TYPE = "FA";

const KIND_BY_TYPE: Record<string, UniEventKind> = {
  KO: "SEMINAR",
  PS: "SEMINAR",
  SE: "SEMINAR",
  TU: "EXERCISE",
  UE: "EXERCISE",
  VO: "LECTURE"
};

/**
 * Reads the summary `<title> <TYPE>, <group>` of C@MPUS. A summary in another shape keeps its text as the title with
 * kind `OTHER` instead of being dropped, so an unknown event type still shows up in the week.
 */
export function mapCampusEvent(event: IcsEvent): CampusEvent {
  const flat = event.summary.replace(LINE_BREAKS, "/").trim();
  const match = SUMMARY.exec(flat);
  const rawTitle = match ? match[1] : flat;
  const title = rawTitle.replace(EXAM_MARKER, "").trim();
  const type = match?.[2];
  const isExam = type === EXAM_TYPE || EXAM_DESCRIPTION.test(event.description ?? "");
  const startAt = icsTimeToDate(event.start);

  return {
    campusId: COURSE_ID.exec(event.url ?? "")?.[1] ?? null,
    endAt: event.end ? icsTimeToDate(event.end) : startAt,
    groupName: match?.[3].trim() || null,
    kind: isExam ? "EXAM" : ((type && KIND_BY_TYPE[type]) || "OTHER"),
    location: event.location?.trim() || null,
    normTitle: normalizeTitle(title),
    startAt,
    status: event.status,
    title,
    uid: event.uid
  };
}
