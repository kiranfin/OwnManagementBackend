import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { EventsQueryDto } from "./dto/events-query.dto";
import { UpdateUniEventDto } from "./dto/update-uni-event.dto";
import { MAX_EVENT_RANGE_DAYS } from "./uni.constants";
import { loadCourseRefs } from "./uni-course-refs";
import { syncExamTodos } from "./uni-exam-todos";
import { EventView, eventRecordSelect, toEventView, topicKey } from "./uni-event.view";

const DAY_MS = 24 * 60 * 60 * 1000;
const EXAM_WORDS = ["prüfung", "klausur"];

export type EventsAnswer = { events: EventView[]; examCandidates: EventView[] };

/** The dates of a time range, and the ILIAS sessions that look like an exam and wait for the user's decision. */
@Injectable()
export class UniEventsService {
  constructor(private readonly prisma: PrismaService) {}

  async range(userId: string, query: EventsQueryDto, now = new Date()): Promise<EventsAnswer> {
    const from = new Date(query.from);
    const to = new Date(query.to);

    if (!(to > from) || to.getTime() - from.getTime() > MAX_EVENT_RANGE_DAYS * DAY_MS) {
      throw new BadRequestException(`Der Zeitraum darf höchstens ${MAX_EVENT_RANGE_DAYS} Tage lang sein`);
    }

    const [courses, events, sessions, candidates] = await Promise.all([
      loadCourseRefs(this.prisma, userId),
      this.prisma.uniEvent.findMany({
        orderBy: { startAt: "asc" },
        select: eventRecordSelect,
        where: { dismissed: false, OR: [{ source: "CAMPUS" }, { kind: "EXAM" }, { possibleDeadline: true }], startAt: { gte: from, lt: to }, userId }
      }),
      this.prisma.uniEvent.findMany({
        select: { courseId: true, startAt: true, title: true },
        where: { courseId: { not: null }, iliasObject: { startsWith: "sess:" }, source: "ILIAS", startAt: { gte: from, lt: to }, userId }
      }),
      this.prisma.uniEvent.findMany({
        orderBy: { startAt: "asc" },
        select: eventRecordSelect,
        where: {
          courseId: { not: null },
          dismissed: false,
          kind: "OTHER",
          OR: EXAM_WORDS.map((word) => ({ title: { contains: word, mode: "insensitive" as const } })),
          source: "ILIAS",
          startAt: { gte: now },
          userId
        }
      })
    ]);
    const topics = new Map(sessions.map((session) => [topicKey(session.courseId, session.startAt), session.title]));

    return {
      events: events.map((event) => toEventView(event, courses, topics)),
      examCandidates: candidates.map((event) => toEventView(event, courses, topics))
    };
  }

  /**
   * Promotes a date to an exam, hides it, or (for an exam) changes its start, end or place. An edit is remembered, so
   * the next sync keeps it. Answers with the changed date.
   */
  async update(userId: string, id: string, dto: UpdateUniEventDto): Promise<EventView> {
    const { endAt, location, startAt, ...flags } = dto;
    const edits = { ...(endAt ? { endAt: new Date(endAt) } : {}), ...(location !== undefined ? { location } : {}), ...(startAt ? { startAt: new Date(startAt) } : {}) };

    if (Object.keys(edits).length > 0) await this.checkExamEdit(userId, id, edits);

    const result = await this.prisma.uniEvent.updateMany({ data: { ...flags, ...edits, ...(Object.keys(edits).length > 0 ? { edited: true } : {}) }, where: { id, userId } });
    if (result.count === 0) throw new NotFoundException("Termin nicht gefunden");
    // A promoted, moved or hidden exam changes its todo.
    await syncExamTodos(this.prisma, userId);

    const event = await this.prisma.uniEvent.findFirstOrThrow({ select: eventRecordSelect, where: { id, userId } });
    return toEventView(event, await loadCourseRefs(this.prisma, userId), new Map());
  }

  /** Only exams are edited by hand, and the end must come after the start. */
  private async checkExamEdit(userId: string, id: string, edits: { endAt?: Date; startAt?: Date }): Promise<void> {
    const event = await this.prisma.uniEvent.findFirst({ select: { endAt: true, kind: true, startAt: true }, where: { id, userId } });
    if (!event) throw new NotFoundException("Termin nicht gefunden");
    if (event.kind !== "EXAM") throw new BadRequestException("Nur Prüfungen lassen sich bearbeiten");
    if (!((edits.endAt ?? event.endAt) > (edits.startAt ?? event.startAt))) throw new BadRequestException("Das Ende muss nach dem Beginn liegen");
  }
}
