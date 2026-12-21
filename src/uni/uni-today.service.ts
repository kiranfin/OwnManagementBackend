import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { addDays, fromWallTime, toWallTime } from "../common/zoned-time";
import { PrismaService } from "../prisma/prisma.service";
import { TODAY_DEADLINE_DAYS, UNI_TIME_ZONE, UPCOMING_EXAM_DAYS, LOOKBACK_DAYS } from "./uni.constants";
import { CourseRef, loadCourseRefs } from "./uni-course-refs";
import { EXAM_KEY_PREFIX } from "./uni-exam-todos";
import { EventView, eventRecordSelect, toEventView, topicKey } from "./uni-event.view";

const DAY_MS = 24 * 60 * 60 * 1000;

export type TodayDeadline = { abbreviation: string | null; color: CourseRef["color"] | null; courseId: string; dueAt: Date; sourceMissingAt: Date | null; title: string; todoId: string };

export type TodayAnswer = {
  deadlines: TodayDeadline[];
  nextEvent: EventView | null;
  nextExam: EventView | null;
  /** ILIAS objects that still need a course. */
  openAssignments: number;
  status: { failing: boolean; feeds: number; lastSuccessAt: Date | null };
  todayEvents: EventView[];
  upcomingExams: EventView[];
};

/** Everything the Heute screen (and later the home screen widget) shows about the semester, in one call. */
@Injectable()
export class UniTodayService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string, now = new Date()): Promise<TodayAnswer> {
    const wall = toWallTime(now, UNI_TIME_ZONE);
    const dayStart = fromWallTime({ ...wall, hour: 0, millisecond: 0, minute: 0, second: 0 }, UNI_TIME_ZONE);
    const dayEnd = addDays(dayStart, 1, UNI_TIME_ZONE);
    const lessons: Prisma.UniEventWhereInput = { dismissed: false, kind: { not: "EXAM" }, source: "CAMPUS", userId };
    const exams: Prisma.UniEventWhereInput = { dismissed: false, kind: "EXAM", userId };

    const [courses, todayEvents, nextEvent, examEvents, todos, openAssignments, feeds, sessions] = await Promise.all([
      loadCourseRefs(this.prisma, userId),
      this.prisma.uniEvent.findMany({ orderBy: { startAt: "asc" }, select: eventRecordSelect, where: { ...lessons, startAt: { gte: dayStart, lt: dayEnd } } }),
      this.prisma.uniEvent.findFirst({ orderBy: { startAt: "asc" }, select: eventRecordSelect, where: { ...lessons, endAt: { gt: now } } }),
      this.prisma.uniEvent.findMany({ orderBy: { startAt: "asc" }, select: eventRecordSelect, take: 20, where: { ...exams, endAt: { gte: now } } }),
      this.prisma.todo.findMany({
        orderBy: { endAt: "asc" },
        select: { endAt: true, externalKey: true, id: true, sourceMissingAt: true, title: true, uniCourseId: true },
        where: { endAt: { gte: dayStart, lt: new Date(dayStart.getTime() + (TODAY_DEADLINE_DAYS + 1) * DAY_MS) }, status: "OPEN", uniCourseId: { not: null }, userId }
      }),
      this.prisma.iliasLink.count({
        where: { courseId: null, ignored: false, lastSeenAt: { gte: new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS) }, userId }
      }),
      this.prisma.uniFeed.findMany({ select: { failingSince: true, lastSuccessAt: true }, where: { userId } }),
      this.prisma.uniEvent.findMany({
        select: { courseId: true, startAt: true, title: true },
        where: { courseId: { not: null }, iliasObject: { startsWith: "sess:" }, source: "ILIAS", startAt: { gte: dayStart, lt: dayEnd }, userId }
      })
    ]);
    const topics = new Map(sessions.map((session) => [topicKey(session.courseId, session.startAt), session.title]));
    const view = (event: Parameters<typeof toEventView>[0]) => toEventView(event, courses, topics);
    const examWindowEnd = now.getTime() + UPCOMING_EXAM_DAYS * DAY_MS;
    const lastSuccess = feeds.flatMap((feed) => feed.lastSuccessAt ?? []).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

    return {
      // Exams have their own entries (`nextExam`, `upcomingExams`), their todos are no deadlines.
      deadlines: todos.filter((todo) => !todo.externalKey?.startsWith(EXAM_KEY_PREFIX)).map((todo) => {
        const course = courses.get(todo.uniCourseId as string);

        return {
          abbreviation: course?.abbreviation ?? null,
          color: course?.color ?? null,
          courseId: todo.uniCourseId as string,
          dueAt: todo.endAt as Date,
          sourceMissingAt: todo.sourceMissingAt,
          title: todo.title,
          todoId: todo.id
        };
      }),
      nextEvent: nextEvent ? view(nextEvent) : null,
      nextExam: examEvents[0] ? view(examEvents[0]) : null,
      openAssignments,
      status: { failing: feeds.some((feed) => feed.failingSince !== null), feeds: feeds.length, lastSuccessAt: lastSuccess },
      todayEvents: todayEvents.map(view),
      upcomingExams: examEvents.filter((event) => event.startAt.getTime() <= examWindowEnd).map(view)
    };
  }
}
