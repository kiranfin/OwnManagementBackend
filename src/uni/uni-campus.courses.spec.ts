import { CampusEvent } from "./campus.mapper";
import { planCourses } from "./uni-campus.courses";

const event = (uid: string, title: string, campusId: string | null, kind: CampusEvent["kind"] = "LECTURE"): CampusEvent => ({
  campusId,
  endAt: new Date("2026-12-14T12:00:00Z"),
  groupName: null,
  kind,
  location: null,
  normTitle: title.toLowerCase(),
  startAt: new Date("2026-12-14T10:30:00Z"),
  status: null,
  title,
  uid
});

const NO_ALIASES = { mergedCampusIds: [], mergedNormTitles: [] };

describe("planCourses", () => {
  it("creates one course per C@MPUS course id", () => {
    const plan = planCourses([event("1", "Advanced Software Engineering", "10"), event("2", "Advanced Software Engineering", "10"), event("3", "Komplexität", "20")], []);

    expect(plan.create.map((course) => [course.title, course.abbreviation, course.color])).toEqual([
      ["Advanced Software Engineering", "ASE", "BLUE"],
      ["Komplexität", "K", "PLUM"]
    ]);
    expect([...plan.keyOf.values()]).toEqual(["new:0", "new:0", "new:1"]);
  });

  it("puts an exam on the lecture course with the same title, even when the exam comes first in the feed", () => {
    const plan = planCourses([event("exam", "Komplexität", "99", "EXAM"), event("lecture", "Komplexität", "20")], []);

    expect(plan.create).toHaveLength(1);
    expect(plan.keyOf.get("exam")).toBe(plan.keyOf.get("lecture"));
  });

  it("gives an exam without lecture a course of its own, shared by its dates", () => {
    const plan = planCourses([event("e1", "Formale Sprachen", "30", "EXAM"), event("e2", "Formale Sprachen", "30", "EXAM")], []);

    expect(plan.create).toEqual([expect.objectContaining({ abbreviation: "FS", campusId: "30" })]);
    expect(plan.keyOf.get("e1")).toBe(plan.keyOf.get("e2"));
  });

  it("finds existing courses and continues the color order after them", () => {
    const plan = planCourses(
      [event("1", "Advanced Software Engineering", "10"), event("2", "Optik", "40")],
      [{ ...NO_ALIASES, campusId: "10", id: "course-ase", normTitle: "advanced software engineering" }]
    );

    expect(plan.keyOf.get("1")).toBe("course-ase");
    expect(plan.create).toEqual([expect.objectContaining({ color: "PLUM", title: "Optik" })]);
  });

  it("matches a date without course id by title", () => {
    const plan = planCourses([event("1", "Tag der Lehre", null), event("2", "Tag der Lehre", null)], []);

    expect(plan.create).toHaveLength(1);
  });

  it("adds the dates of a merged course to the course it was merged into", () => {
    const merged = { campusId: "10", id: "course-ase", mergedCampusIds: ["11"], mergedNormTitles: ["ase übung"], normTitle: "ase vorlesung" };
    const plan = planCourses([event("lecture", "ASE Vorlesung", "10"), event("exercise", "ASE Übung", "11", "EXERCISE"), event("exam", "ASE Übung", "99", "EXAM")], [merged]);

    expect(plan.create).toEqual([]);
    expect([...plan.keyOf.values()]).toEqual(["course-ase", "course-ase", "course-ase"]);
  });
});
