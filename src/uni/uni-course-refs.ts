import { UniColor } from "./uni-color";
import { PrismaService } from "../prisma/prisma.service";

/** What a list row needs of a course: its tile. */
export type CourseRef = { abbreviation: string; color: UniColor; id: string };

/** The tiles of all courses of a user by id, in one query. */
export async function loadCourseRefs(prisma: PrismaService, userId: string): Promise<Map<string, CourseRef>> {
  const courses = await prisma.uniCourse.findMany({ select: { abbreviation: true, color: true, id: true }, where: { userId } });
  // The column is text, the DTOs only let a `UniColor` in.
  return new Map(courses.map((course) => [course.id, { ...course, color: course.color as UniColor }]));
}
