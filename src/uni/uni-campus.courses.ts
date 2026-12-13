import { colorForCourse, defaultAbbreviation } from "./uni-abbreviation";
import { CampusEvent } from "./campus.mapper";
import { UniColor } from "@prisma/client";
import { CourseAliases } from "./uni-course-merge";

export type CourseRef = CourseAliases & { campusId: string | null; id: string; normTitle: string };
export type NewCourse = { abbreviation: string; campusId: string | null; color: UniColor; normTitle: string; title: string };

export type CoursePlan = {
  /** Courses to create, in the order of the `new:<n>` keys. */
  create: NewCourse[];
  /** Course key of every event uid: an existing course id, or `new:<n>` for a course in `create`. */
  keyOf: Map<string, string>;
};

const newKey = (index: number) => `new:${index}`;

const hasTitle = (course: CourseRef, normTitle: string) => course.normTitle === normTitle || course.mergedNormTitles.includes(normTitle);
const hasCampusId = (course: CourseRef, campusId: string) => course.campusId === campusId || course.mergedCampusIds.includes(campusId);

/**
 * Decides which course each C@MPUS date belongs to. Dates match their course by the stable C@MPUS course id. An exam
 * has an id of its own, so it first looks for the lecture course with the same title and only gets a course of its
 * own (an exam only course) when there is none.
 */
export function planCourses(events: CampusEvent[], existing: CourseRef[]): CoursePlan {
  const known: Array<CourseRef & { key: string }> = existing.map((course) => ({ ...course, key: course.id }));
  const plan: CoursePlan = { create: [], keyOf: new Map() };
  // Lectures first, so an exam finds the course that a lecture of the same feed creates.
  const ordered = [...events.filter((event) => event.kind !== "EXAM"), ...events.filter((event) => event.kind === "EXAM")];

  for (const event of ordered) {
    const byTitle = () => known.find((course) => hasTitle(course, event.normTitle));
    const { campusId } = event;
    const byId = () => (campusId ? known.find((course) => hasCampusId(course, campusId)) : undefined);
    let course = event.kind === "EXAM" ? (byTitle() ?? byId()) : campusId ? byId() : byTitle();

    if (!course) {
      const created: NewCourse = {
        abbreviation: defaultAbbreviation(event.title),
        campusId: event.campusId,
        color: colorForCourse(existing.length + plan.create.length),
        normTitle: event.normTitle,
        title: event.title
      };

      course = { campusId: created.campusId, id: "", key: newKey(plan.create.length), mergedCampusIds: [], mergedNormTitles: [], normTitle: created.normTitle };
      plan.create.push(created);
      known.push(course);
    }

    plan.keyOf.set(event.uid, course.key);
  }

  return plan;
}
