import { mapCampusEvent } from "./campus.mapper";
import { readFixture } from "./fixtures/read-fixture";
import { IcsEvent, parseIcs } from "./ics.parser";

const base: IcsEvent = {
  description: "fix; Abhaltung; ",
  end: { allDay: false, at: new Date("2026-12-14T12:00:00Z") },
  location: "PWR 47 - V 47.02 (PF47EGV 47.02)",
  start: { allDay: false, at: new Date("2026-12-14T10:30:00Z") },
  status: "CONFIRMED",
  summary: "Advanced Software Engineering VO, Standardgruppe",
  uid: "1@uni-stuttgart.de",
  url: "https://campus.uni-stuttgart.de/cusonline/wbLv.wbShowLVDetail?pStpSpNr=457902"
};

const mapped = () => parseIcs(readFixture("campus.sample.ics")).events.map(mapCampusEvent);

describe("mapCampusEvent", () => {
  it("reads title, type, group, room and course id", () => {
    expect(mapCampusEvent(base)).toEqual({
      campusId: "457902",
      endAt: new Date("2026-12-14T12:00:00Z"),
      groupName: "Standardgruppe",
      kind: "LECTURE",
      location: "PWR 47 - V 47.02 (PF47EGV 47.02)",
      normTitle: "advanced software engineering",
      startAt: new Date("2026-12-14T10:30:00Z"),
      status: "CONFIRMED",
      title: "Advanced Software Engineering",
      uid: "1@uni-stuttgart.de"
    });
  });

  it.each([
    ["VO", "LECTURE"],
    ["UE", "EXERCISE"],
    ["TU", "EXERCISE"],
    ["SE", "SEMINAR"],
    ["PS", "SEMINAR"],
    ["KO", "SEMINAR"],
    ["FA", "EXAM"],
    ["PR", "OTHER"]
  ])("maps type %s to %s", (type, kind) => {
    expect(mapCampusEvent({ ...base, summary: `Kurs ${type}, Gruppe 04` }).kind).toBe(kind);
  });

  it("detects an exam by its description when the type is unknown", () => {
    const event = mapCampusEvent({ ...base, description: "fix; Prüfungstermin; Hinweis", summary: "Kurs XX, Standardgruppe" });

    expect(event.kind).toBe("EXAM");
  });

  it("keeps a summary in another shape as an event of kind OTHER", () => {
    const event = mapCampusEvent({ ...base, end: null, summary: "Tag der offenen Tür" });

    expect(event).toMatchObject({ groupName: null, kind: "OTHER", title: "Tag der offenen Tür" });
    expect(event.endAt).toEqual(event.startAt);
  });

  it("finds the lecture, exercise and exam dates of the sample feed", () => {
    const events = mapped();
    const kinds = events.reduce<Record<string, number>>((count, event) => ({ ...count, [event.kind]: (count[event.kind] ?? 0) + 1 }), {});

    expect(kinds).toEqual({ EXAM: 3, EXERCISE: 2, LECTURE: 4, SEMINAR: 5 });
    const exams = events.filter((event) => event.kind === "EXAM").sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

    expect(exams.map((event) => event.title)).toEqual([
      "Formale Sprachen und Berechenbarkeit",
      "Komplexitätstheorie und Algorithmik",
      "Advanced Software Engineering"
    ]);
  });

  it("fixes the escaped line break of UNIX/Linux", () => {
    const linux = mapped().find((event) => event.title.startsWith("Einführung in UNIX"));

    expect(linux?.title).toBe("Einführung in UNIX/Linux (LPIC-Essentials)");
    expect(linux?.groupName).toBe("Standardgruppe");
    expect(linux?.kind).toBe("SEMINAR");
  });

  it("gives exam and lecture of a course the same normalized title but not the same course id", () => {
    const events = mapped();
    const lecture = events.find((event) => event.kind === "LECTURE" && event.title === "Komplexitätstheorie und Algorithmik");
    const exam = events.find((event) => event.kind === "EXAM" && event.title === "Komplexitätstheorie und Algorithmik");

    expect(exam?.normTitle).toBe(lecture?.normTitle);
    expect(exam?.campusId).not.toBe(lecture?.campusId);
    expect(exam?.startAt).toEqual(new Date("2027-03-04T11:00:00Z"));
  });
});
