import { BadRequestException, Injectable } from "@nestjs/common";
import { UniAssignedBy, UniSuggestion } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AssignIliasLinksDto } from "./dto/assign-ilias-links.dto";
import { LOOKBACK_DAYS } from "./uni.constants";

const DAY_MS = 24 * 60 * 60 * 1000;

/** An ILIAS object as the assign screen lists it. */
export type IliasLinkView = {
  assignedBy: UniAssignedBy | null;
  courseId: string | null;
  /** Dates and deadlines the object has right now. */
  count: number;
  ignored: boolean;
  label: string;
  nextDueAt: Date | null;
  objectKey: string;
  suggestedCourseId: string | null;
  suggestion: UniSuggestion | null;
};

/** Which course an ILIAS object belongs to. Assigning also moves the todos and dates of the object. */
@Injectable()
export class UniLinksService {
  constructor(private readonly prisma: PrismaService) {}

  /** Objects that showed up in a feed in the last weeks, the ones still waiting for a course first. */
  async list(userId: string, now = new Date()): Promise<IliasLinkView[]> {
    const links = await this.prisma.iliasLink.findMany({
      orderBy: { label: "asc" },
      where: { lastSeenAt: { gte: new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS) }, userId }
    });
    const keys = links.map((link) => link.objectKey);
    const [todos, events] = await Promise.all([
      this.prisma.todo.findMany({ select: { endAt: true, status: true, uniObjectKey: true }, where: { uniObjectKey: { in: keys }, userId } }),
      this.prisma.uniEvent.findMany({ select: { iliasObject: true, startAt: true }, where: { iliasObject: { in: keys }, userId } })
    ]);

    return links.map((link) => {
      const dates = [
        ...todos.filter((todo) => todo.uniObjectKey === link.objectKey && todo.status === "OPEN" && todo.endAt).map((todo) => todo.endAt as Date),
        ...events.filter((event) => event.iliasObject === link.objectKey).map((event) => event.startAt)
      ];
      const upcoming = dates.filter((date) => date >= now).sort((a, b) => a.getTime() - b.getTime());

      return {
        assignedBy: link.assignedBy,
        count: todos.filter((todo) => todo.uniObjectKey === link.objectKey).length + events.filter((event) => event.iliasObject === link.objectKey).length,
        courseId: link.courseId,
        ignored: link.ignored,
        label: link.label,
        nextDueAt: upcoming[0] ?? null,
        objectKey: link.objectKey,
        suggestedCourseId: link.suggestedCourseId,
        suggestion: link.suggestion
      };
    });
  }

  /** The user decides: sets the course (or ignores the objects) and moves their todos and dates along. */
  async assign(userId: string, dto: AssignIliasLinksDto): Promise<IliasLinkView[]> {
    const ignored = dto.ignored ?? false;
    const courseId = ignored ? null : (dto.courseId ?? null);

    if (courseId && !(await this.prisma.uniCourse.findFirst({ select: { id: true }, where: { id: courseId, userId } }))) {
      throw new BadRequestException("Fach nicht gefunden");
    }

    await this.prisma.$transaction([
      this.prisma.iliasLink.updateMany({ data: { assignedBy: "USER", courseId, ignored }, where: { objectKey: { in: dto.objectKeys }, userId } }),
      this.prisma.todo.updateMany({ data: { uniCourseId: courseId }, where: { uniObjectKey: { in: dto.objectKeys }, userId } }),
      this.prisma.uniEvent.updateMany({ data: { courseId }, where: { iliasObject: { in: dto.objectKeys }, userId } })
    ]);

    return this.list(userId);
  }
}
