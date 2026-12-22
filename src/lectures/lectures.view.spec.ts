import { StudyLecture, StudySubject, UniCourse } from "@prisma/client";
import { subjectView } from "./lectures.view";

const course = { abbreviation: "ASE", color: "BLUE", id: "c1", title: "Advanced Software Engineering" } as UniCourse;
const date = (day: string) => ({ endAt: new Date(`${day}T11:00:00Z`), startAt: new Date(`${day}T09:00:00Z`), uid: day });
const lecture = (number: number, over: Partial<StudyLecture> = {}) =>
  ({ date: null, id: `l${number}`, number, pinCarries: false, pinUid: null, position: 0, readAt: null, readingMinutes: 10, remoteId: `v${number}`, title: `T${number}`, ...over }) as StudyLecture;

const view = (lectures: StudyLecture[]) => {
  const subject = { examDate: null, id: "s1", lectures, linkedBy: "AUTO", mode: "DATES", remoteId: "ase", title: "ASE" } as StudySubject & { lectures: StudyLecture[] };
  return subjectView({ course, dates: [date("2026-11-02"), date("2026-11-09"), date("2026-11-16")], examStart: null, subject }, new Date("2026-12-01T00:00:00Z"), "Europe/Berlin");
};

describe("subjectView", () => {
  it("tells the app whether a pin takes the following lectures along", () => {
    const [first, second] = view([lecture(1), lecture(2, { pinCarries: true, pinUid: "2026-11-16" })]).slots;

    expect(first.lecture).toMatchObject({ carries: false, pinned: false });
    expect(second.lecture).toMatchObject({ carries: true, pinned: true });
  });

  it("marks a lecture whose day comes from Study, and names the subject in Study", () => {
    const subject = view([lecture(1, { date: "2026-11-09" }), lecture(2)]);

    expect(subject.remoteId).toBe("ase");
    expect(subject.slots.map((slot) => slot.lecture?.dated)).toEqual([true, false]);
  });
});
