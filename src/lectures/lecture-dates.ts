import { PrismaService } from "../prisma/prisma.service";
import { semesterOf } from "./lecture-semester";
import { LectureDate } from "./lecture-slots";

/** The C@MPUS lecture dates of the current semester per course, sorted by start. */
export async function loadLectureDates(
  prisma: PrismaService,
  userId: string,
  courseIds: string[],
  now: Date,
  timeZone: string
): Promise<Map<string, LectureDate[]>> {
  const { from, to } = semesterOf(now, timeZone);
  const events = await prisma.uniEvent.findMany({
    orderBy: [{ startAt: "asc" }, { uid: "asc" }],
    select: { courseId: true, endAt: true, startAt: true, uid: true },
    where: { courseId: { in: courseIds }, dismissed: false, kind: "LECTURE", source: "CAMPUS", startAt: { gte: from, lt: to }, userId }
  });
  const byCourse = new Map<string, LectureDate[]>();

  for (const { courseId, ...date } of events) {
    if (!courseId) continue;
    byCourse.set(courseId, [...(byCourse.get(courseId) ?? []), date]);
  }

  return byCourse;
}
