import { Injectable, NotFoundException } from "@nestjs/common";
import { CourseView } from "./uni-course.view";
import { PrismaService } from "../prisma/prisma.service";
import { UpdateUniCourseDto } from "./dto/update-uni-course.dto";
import { courseFlags } from "./uni-course-flags";
import { weeklySlots } from "./uni-slots";

const PLAIN_KINDS = ["LECTURE", "EXERCISE", "SEMINAR"] as const;

/** The courses of a user with their weekly slots, exam, deadline counts and hints. */
@Injectable()
export class UniCoursesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string): Promise<CourseView[]> {
    return this.build(userId);
  }

  async update(userId: string, id: string, dto: UpdateUniCourseDto): Promise<CourseView> {
    const { archived, ...rest } = dto;
    const result = await this.prisma.uniCourse.updateMany({
      data: { ...rest, ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }) },
      where: { id, userId }
    });
    if (result.count === 0) throw new NotFoundException("Fach nicht gefunden");

    const [course] = await this.build(userId, id);
    return course;
  }

  private async build(userId: string, onlyId?: string): Promise<CourseView[]> {
    const now = new Date();
    const ofCourse = onlyId ? { courseId: onlyId } : { courseId: { not: null } };
    const [courses, events, links, todos] = await Promise.all([
      this.prisma.uniCourse.findMany({ orderBy: { title: "asc" }, where: { id: onlyId, userId } }),
      this.prisma.uniEvent.findMany({
        select: { endAt: true, groupName: true, id: true, kind: true, location: true, startAt: true, courseId: true },
        where: { dismissed: false, OR: [{ source: "CAMPUS" }, { kind: "EXAM" }], userId, ...ofCourse }
      }),
      this.prisma.iliasLink.findMany({ orderBy: { label: "asc" }, where: { ignored: false, userId, ...ofCourse } }),
      this.prisma.todo.findMany({
        select: { externalKey: true, status: true, uniCourseId: true },
        where: { status: { not: "ARCHIVED" }, uniCourseId: onlyId ?? { not: null }, userId }
      })
    ]);

    return courses.map((course) => {
      const own = events.filter((event) => event.courseId === course.id);
      const ownLinks = links.filter((link) => link.courseId === course.id);
      const ownTodos = todos.filter((todo) => todo.uniCourseId === course.id);
      const kinds = PLAIN_KINDS.filter((kind) => own.some((event) => event.kind === kind));
      const exams = own.filter((event) => event.kind === "EXAM").sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
      const nextExam = exams.find((event) => event.endAt >= now) ?? exams[exams.length - 1] ?? null;

      return {
        abbreviation: course.abbreviation,
        archived: course.archivedAt !== null,
        color: course.color,
        deadlineCount: ownTodos.length,
        exam: nextExam && { endAt: nextExam.endAt, id: nextExam.id, location: nextExam.location, startAt: nextExam.startAt },
        flags: courseFlags({
          hasExam: exams.length > 0,
          hasIliasDeadlines: ownLinks.some((link) => link.objectKey.startsWith("exc:")) || ownTodos.some((todo) => todo.externalKey?.startsWith("ilias:")),
          hasRelativeDeadline: ownLinks.some((link) => link.hasRelativeDeadline),
          kinds: new Set(kinds),
          noDeadlines: course.noDeadlines
        }),
        id: course.id,
        iliasObjects: ownLinks.map((link) => ({ assignedBy: link.assignedBy, label: link.label, objectKey: link.objectKey })),
        kinds,
        noDeadlines: course.noDeadlines,
        openDeadlineCount: ownTodos.filter((todo) => todo.status === "OPEN").length,
        slots: weeklySlots(own.filter((event) => event.kind !== "EXAM")),
        title: course.title
      };
    });
  }
}
