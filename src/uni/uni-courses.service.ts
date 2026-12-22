import { randomUUID } from "node:crypto";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { CourseView } from "./uni-course.view";
import { PrismaService } from "../prisma/prisma.service";
import { CreateUniCourseDto } from "./dto/create-uni-course.dto";
import { CreateUniExamDto } from "./dto/create-uni-exam.dto";
import { MergeUniCourseDto } from "./dto/merge-uni-course.dto";
import { UpdateUniCourseDto } from "./dto/update-uni-course.dto";
import { MANUAL_UID_PREFIX } from "./uni.constants";
import { UniColor } from "./uni-color";
import { colorForCourse, defaultAbbreviation } from "./uni-abbreviation";
import { courseFlags } from "./uni-course-flags";
import { EXAM_KEY_PREFIX, syncExamTodos } from "./uni-exam-todos";
import { mergeAliases } from "./uni-course-merge";
import { weeklySlots } from "./uni-slots";
import { normalizeTitle } from "./uni-title";

const PLAIN_KINDS = ["LECTURE", "EXERCISE", "SEMINAR"] as const;

/** The courses of a user with their weekly slots, exam, deadline counts and hints. */
@Injectable()
export class UniCoursesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string): Promise<CourseView[]> {
    return this.build(userId);
  }

  /**
   * Adds a course by hand. A course that was deleted before (hidden, see `remove`) with the same title comes back
   * instead of a second one, and the next sync fills it again.
   */
  async create(userId: string, dto: CreateUniCourseDto): Promise<CourseView> {
    const normTitle = normalizeTitle(dto.title);
    if (!normTitle) throw new BadRequestException("Bitte gib einen Namen ein");

    const existing = await this.prisma.uniCourse.findMany({ select: { archivedAt: true, id: true, normTitle: true }, where: { userId } });
    const same = existing.find((course) => course.normTitle === normTitle);
    if (same && !same.archivedAt) throw new BadRequestException("Dieses Fach gibt es schon");

    const data = { abbreviation: dto.abbreviation ?? defaultAbbreviation(dto.title), color: dto.color ?? colorForCourse(existing.length), title: dto.title };
    const course = same
      ? await this.prisma.uniCourse.update({ data: { ...data, archivedAt: null }, select: { id: true }, where: { id: same.id } })
      : await this.prisma.uniCourse.create({ data: { ...data, normTitle, userId }, select: { id: true } });

    const [created] = await this.build(userId, course.id);
    return created;
  }

  /**
   * Adds an exam date to a course by hand, for an exam C@MPUS does not list. The date is marked as edited and carries
   * a `manual:` uid, so no sync touches it.
   */
  async addExam(userId: string, id: string, dto: CreateUniExamDto): Promise<CourseView> {
    const course = await this.prisma.uniCourse.findFirst({ select: { id: true, title: true }, where: { id, userId } });
    if (!course) throw new NotFoundException("Fach nicht gefunden");

    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    if (!(endAt > startAt)) throw new BadRequestException("Das Ende muss nach dem Beginn liegen");

    await this.prisma.uniEvent.create({
      data: { courseId: id, edited: true, endAt, kind: "EXAM", location: dto.location ?? null, source: "CAMPUS", startAt, title: course.title, uid: `${MANUAL_UID_PREFIX}${randomUUID()}`, userId }
    });
    await syncExamTodos(this.prisma, userId);

    const [updated] = await this.build(userId, id);
    return updated;
  }

  /**
   * Deletes a course with its dates. Its ILIAS objects wait for a new course again and its todos stay without one. A
   * course that came from C@MPUS is only hidden, otherwise the next sync would create it again; the sync then skips
   * its dates.
   */
  async remove(userId: string, id: string): Promise<{ success: true }> {
    const course = await this.prisma.uniCourse.findFirst({ where: { id, userId } });
    if (!course) throw new NotFoundException("Fach nicht gefunden");

    const fromCampus = course.campusId !== null || course.mergedCampusIds.length > 0;

    await this.prisma.$transaction([
      this.prisma.uniEvent.deleteMany({ where: { courseId: id, userId } }),
      this.prisma.iliasLink.updateMany({ data: { assignedBy: null, courseId: null }, where: { courseId: id, userId } }),
      this.prisma.iliasLink.updateMany({ data: { suggestedCourseId: null, suggestion: null }, where: { suggestedCourseId: id, userId } }),
      this.prisma.todo.updateMany({ data: { uniCourseId: null }, where: { uniCourseId: id, userId } }),
      // The course is often only archived, so the lecture subjects have to let go of it here. They are matched anew.
      this.prisma.studySubject.updateMany({ data: { courseId: null, linkedBy: null }, where: { courseId: id, userId } }),
      fromCampus ? this.prisma.uniCourse.update({ data: { archivedAt: new Date() }, where: { id } }) : this.prisma.uniCourse.delete({ where: { id } })
    ]);
    // Its exams are gone, so their open todos go too.
    await syncExamTodos(this.prisma, userId);

    return { success: true };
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

  /**
   * Folds `id` into `dto.intoId`: its dates, ILIAS objects and submissions move over, the course is deleted and the
   * target remembers its C@MPUS id and title, so a later sync keeps filling the target.
   */
  async merge(userId: string, id: string, dto: MergeUniCourseDto): Promise<CourseView> {
    if (id === dto.intoId) throw new BadRequestException("Ein Fach lässt sich nicht mit sich selbst zusammenführen");

    const [source, target] = await Promise.all([
      this.prisma.uniCourse.findFirst({ where: { id, userId } }),
      this.prisma.uniCourse.findFirst({ where: { id: dto.intoId, userId } })
    ]);
    if (!source || !target) throw new NotFoundException("Fach nicht gefunden");

    await this.prisma.$transaction([
      this.prisma.uniEvent.updateMany({ data: { courseId: target.id }, where: { courseId: source.id, userId } }),
      this.prisma.iliasLink.updateMany({ data: { courseId: target.id }, where: { courseId: source.id, userId } }),
      this.prisma.iliasLink.updateMany({ data: { suggestedCourseId: target.id }, where: { suggestedCourseId: source.id, userId } }),
      this.prisma.todo.updateMany({ data: { uniCourseId: target.id }, where: { uniCourseId: source.id, userId } }),
      this.prisma.studySubject.updateMany({ data: { courseId: target.id }, where: { courseId: source.id, userId } }),
      this.prisma.uniCourse.update({ data: mergeAliases(target, source), where: { id: target.id } }),
      this.prisma.uniCourse.delete({ where: { id: source.id } })
    ]);

    const [merged] = await this.build(userId, target.id);
    return merged;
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
    // An exam todo belongs to its course but is no submission, so it is not counted.
    const submissions = todos.filter((todo) => !todo.externalKey?.startsWith(EXAM_KEY_PREFIX));

    return courses.map((course) => {
      const own = events.filter((event) => event.courseId === course.id);
      const ownLinks = links.filter((link) => link.courseId === course.id);
      const ownTodos = submissions.filter((todo) => todo.uniCourseId === course.id);
      const kinds = PLAIN_KINDS.filter((kind) => own.some((event) => event.kind === kind));
      const exams = own.filter((event) => event.kind === "EXAM").sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
      const nextExam = exams.find((event) => event.endAt >= now) ?? exams[exams.length - 1] ?? null;

      return {
        abbreviation: course.abbreviation,
        archived: course.archivedAt !== null,
        color: course.color as UniColor,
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
