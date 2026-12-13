import { courseFlags } from "./uni-course-flags";

const base = { hasExam: true, hasIliasDeadlines: false, hasRelativeDeadline: false, kinds: new Set(["EXERCISE" as const]), noDeadlines: false };

describe("courseFlags", () => {
  it("warns about a course with exercises and no ILIAS deadlines", () => {
    expect(courseFlags(base)).toEqual(["NO_DEADLINES_FROM_ILIAS"]);
  });

  it("is quiet once deadlines exist or the user said there are none", () => {
    expect(courseFlags({ ...base, hasIliasDeadlines: true })).toEqual([]);
    expect(courseFlags({ ...base, noDeadlines: true })).toEqual([]);
    expect(courseFlags({ ...base, kinds: new Set(["LECTURE" as const]) })).toEqual([]);
  });

  it("reports relative deadlines instead of missing ones, and a missing exam", () => {
    expect(courseFlags({ ...base, hasExam: false, hasRelativeDeadline: true })).toEqual(["RELATIVE_DEADLINE", "NO_EXAM"]);
  });
});
