import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { loadLectureDates } from "./lecture-dates";
import { defaultMode, matchCourse } from "./study-link";

/** Links subjects to Uni courses and decides once how each one is listed. */
@Injectable()
export class StudyAssignService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService
  ) {}

  /** Subjects the user linked keep their course, the others follow the best match of the moment. */
  async assign(userId: string, now = new Date()): Promise<void> {
    const [subjects, courses] = await Promise.all([
      this.prisma.studySubject.findMany({ include: { _count: { select: { lectures: true } } }, where: { userId } }),
      this.prisma.uniCourse.findMany({ select: { id: true, mergedNormTitles: true, normTitle: true }, where: { archivedAt: null, userId } })
    ]);
    const linked = subjects.map((subject) => ({
      courseId: subject.linkedBy === "USER" ? subject.courseId : matchCourse(subject.normTitle, courses),
      subject
    }));
    const courseIds = linked.flatMap(({ courseId }) => (courseId ? [courseId] : []));
    const dates = await loadLectureDates(this.prisma, userId, courseIds, now, this.config.getOrThrow<string>("APP_TIME_ZONE"));

    for (const { courseId, subject } of linked) {
      const ofCourse = dates.get(courseId ?? "") ?? [];
      // A mode that was decided for another course says nothing about this one.
      const kept = courseId === subject.courseId || subject.modeSetByUser ? subject.mode : null;
      const datesSoFar = ofCourse.filter((date) => date.startAt <= now).length;
      const mode = kept ?? (ofCourse.length > 0 ? defaultMode(subject._count.lectures, datesSoFar) : null);
      const linkedBy = subject.linkedBy === "USER" ? ("USER" as const) : courseId ? ("AUTO" as const) : null;

      if (courseId === subject.courseId && mode === subject.mode && linkedBy === subject.linkedBy) continue;

      // The conditions keep a choice the user made while this ran.
      await this.prisma.studySubject.updateMany({
        data: { courseId, linkedBy, mode },
        where: { courseId: subject.courseId, id: subject.id, linkedBy: subject.linkedBy, userId }
      });
    }
  }
}
