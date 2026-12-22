import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { StudyConnection } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { PinStudyLectureDto } from "./dto/pin-study-lecture.dto";
import { UpdateStudySubjectDto } from "./dto/update-study-subject.dto";
import { loadLectureDates } from "./lecture-dates";
import { LectureDate } from "./lecture-slots";
import { courseChip, LecturesView, subjectView } from "./lectures.view";
import { StudyAssignService } from "./study-assign.service";
import { STUDY_ERRORS, StudyErrorCode } from "./study-error";

const connectionView = (connection: StudyConnection): NonNullable<LecturesView["connection"]> => {
  const code = connection.lastError as StudyErrorCode | null;

  return {
    hasProgress: connection.progressAt !== null,
    host: new URL(connection.baseUrl).host,
    lastError: code && { code, message: STUDY_ERRORS[code] },
    lastSuccessAt: connection.lastSuccessAt
  };
};

/** The stored state of the module and the choices of the user. Never waits for Study. */
@Injectable()
export class LecturesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignment: StudyAssignService,
    private readonly config: ConfigService
  ) {}

  async view(userId: string, now = new Date()): Promise<LecturesView> {
    const [connection, courses, subjects] = await Promise.all([
      this.prisma.studyConnection.findUnique({ where: { userId } }),
      this.prisma.uniCourse.findMany({ orderBy: { title: "asc" }, where: { userId } }),
      this.prisma.studySubject.findMany({ include: { lectures: true }, orderBy: [{ position: "asc" }, { remoteId: "asc" }], where: { userId } })
    ]);
    const courseIds = subjects.flatMap((subject) => (subject.courseId ? [subject.courseId] : []));
    const [dates, exams] = await Promise.all([
      loadLectureDates(this.prisma, userId, courseIds, now, this.timeZone()),
      this.prisma.uniEvent.findMany({
        orderBy: { startAt: "asc" },
        select: { courseId: true, endAt: true, startAt: true },
        where: { courseId: { in: courseIds }, dismissed: false, kind: "EXAM", userId }
      })
    ]);

    return {
      connection: connection && connectionView(connection),
      courses: courses.filter((course) => !course.archivedAt).map(courseChip),
      subjects: subjects.map((subject) => {
        const ofCourse = exams.filter((exam) => exam.courseId === subject.courseId);
        const exam = ofCourse.find((entry) => entry.endAt >= now) ?? ofCourse[ofCourse.length - 1];
        const course = courses.find((entry) => entry.id === subject.courseId) ?? null;

        return subjectView({ course, dates: dates.get(subject.courseId ?? "") ?? [], examStart: exam?.startAt ?? null, subject }, now, this.timeZone());
      })
    };
  }

  /** The lecture dates of the course of a subject, to move a lecture through them. */
  async dates(userId: string, subjectId: string): Promise<LectureDate[]> {
    const subject = await this.prisma.studySubject.findFirst({ select: { courseId: true }, where: { id: subjectId, userId } });
    if (!subject) throw new NotFoundException("Fach nicht gefunden");

    return this.datesOf(userId, subject.courseId);
  }

  async updateSubject(userId: string, id: string, dto: UpdateStudySubjectDto): Promise<LecturesView> {
    const subject = await this.prisma.studySubject.findFirst({ where: { id, userId } });
    if (!subject) throw new NotFoundException("Fach nicht gefunden");

    const { courseId, mode } = dto;
    if (courseId && !(await this.prisma.uniCourse.findFirst({ select: { id: true }, where: { archivedAt: null, id: courseId, userId } }))) {
      throw new NotFoundException("Uni Fach nicht gefunden");
    }

    const link = courseId === undefined ? {} : { courseId, linkedBy: "USER" as const };
    const moved = courseId !== undefined && courseId !== subject.courseId;
    const listing = mode ? { mode, modeSetByUser: true } : moved && !subject.modeSetByUser ? { mode: null } : {};

    await this.prisma.studySubject.update({ data: { ...link, ...listing }, where: { id } });
    await this.assignment.assign(userId);

    return this.view(userId);
  }

  /** Moves a lecture to another date of its course, `uid` null lets it be counted again. */
  async pin(userId: string, lectureId: string, { carries, uid }: PinStudyLectureDto): Promise<LecturesView> {
    const lecture = await this.prisma.studyLecture.findFirst({
      select: { subject: { select: { courseId: true } } },
      where: { id: lectureId, subject: { userId } }
    });
    if (!lecture) throw new NotFoundException("Vorlesung nicht gefunden");

    if (uid !== null && !(await this.datesOf(userId, lecture.subject.courseId)).some((date) => date.uid === uid)) {
      throw new BadRequestException("Diesen Termin gibt es in dem Fach nicht");
    }

    await this.prisma.studyLecture.update({ data: { pinCarries: uid !== null && (carries ?? false), pinUid: uid }, where: { id: lectureId } });

    return this.view(userId);
  }

  private async datesOf(userId: string, courseId: string | null): Promise<LectureDate[]> {
    if (!courseId) return [];

    const dates = await loadLectureDates(this.prisma, userId, [courseId], new Date(), this.timeZone());
    return dates.get(courseId) ?? [];
  }

  private timeZone(): string {
    return this.config.getOrThrow<string>("APP_TIME_ZONE");
  }
}
