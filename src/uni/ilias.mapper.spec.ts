import { readFixture } from "./fixtures/read-fixture";
import { IcsEvent, parseIcs } from "./ics.parser";
import { classifyIliasEvent, IliasEntry } from "./ilias.mapper";

const entries = (): IliasEntry[] =>
  parseIcs(readFixture("ilias.sample.ics")).events.flatMap((event) => classifyIliasEvent(event) ?? []);

const byObject = (key: string) => entries().filter((entry) => entry.objectKey === key);

const event = (summary: string, url: string, start: IcsEvent["start"], end: IcsEvent["end"] = null): IcsEvent => ({
  description: null,
  end,
  location: null,
  start,
  status: null,
  summary,
  uid: "1_Uni_Stuttgart@https://ilias3.uni-stuttgart.de",
  url
});

describe("classifyIliasEvent", () => {
  it("reads KTA Blatt 4 as a deadline due 23:59 local time", () => {
    const sheet = byObject("exc:4663205").find((entry) => entry.title === "Blatt 4");

    expect(sheet).toMatchObject({ kind: "DEADLINE", objectType: "exc", refId: "4663205", relative: false });
    expect(sheet?.dueAt).toEqual(new Date("2026-12-20T22:59:00Z"));
  });

  it("reads an all day deadline as due at 23:59 of that day, in summer time", () => {
    const topics = byObject("crs:4554745").find((entry) => entry.title === "Themenpräferenzen");

    expect(topics).toMatchObject({ allDay: true, kind: "DEADLINE" });
    expect(topics?.dueAt).toEqual(new Date("2026-10-18T21:59:00Z"));
  });

  it("finds the deadlines of the course object and of the exercise objects", () => {
    const deadlines = entries().filter((entry) => entry.kind === "DEADLINE");

    expect(deadlines.map((entry) => entry.objectKey)).toEqual(
      expect.arrayContaining(["exc:4663205", "exc:4673045", "exc:4611311", "exc:4611317", "crs:4554745"])
    );
    expect(deadlines.every((entry) => entry.dueAt !== null && !entry.title.includes("Abgabetermin"))).toBe(true);
  });

  it("sorts the other entries by suffix and object type", () => {
    const kindOf = (key: string, title: string) => byObject(key).find((entry) => entry.title === title)?.kind;

    expect(kindOf("crs:4554866", "Advanced Software Engineering (Vorlesung und Übung)")).toBe("COURSE_BOUNDS");
    expect(kindOf("grp:4636911", "Gruppe 10")).toBe("REGISTRATION");
    expect(kindOf("sess:4649676", "Übung 02")).toBe("SESSION");
    expect(kindOf("crs:4554745", "Einführungsveranstaltung")).toBe("OTHER");
    expect(kindOf("crs:4554745", "Themenzuteilung")).toBe("OTHER");
  });

  it("strips the suffix from the title of course bounds", () => {
    expect(byObject("crs:4553345").map((entry) => entry.title)).toEqual([
      "Komplexitätstheorie und Algorithmik [Vorlesung]",
      "Komplexitätstheorie und Algorithmik [Vorlesung]"
    ]);
  });

  it("keeps a possible deadline apart from a sure one", () => {
    const entry = classifyIliasEvent(event("Einreichung Poster", "https://ilias3.uni-stuttgart.de/go/crs/1", { allDay: true, day: "2026-12-01" }));

    expect(entry).toMatchObject({ kind: "POSSIBLE_DEADLINE", title: "Einreichung Poster" });
    expect(entry?.dueAt).toEqual(new Date("2026-12-01T22:59:00Z"));
  });

  it("flags a deadline in 1970 as relative", () => {
    const entry = classifyIliasEvent(
      event("Blatt 7 (Abgabetermin)", "https://ilias3.uni-stuttgart.de/go/exc/9", { allDay: false, at: new Date("1970-01-15T10:00:00Z") })
    );

    expect(entry).toMatchObject({ kind: "DEADLINE", relative: true });
  });

  it("gives an entry without an ILIAS link no object", () => {
    expect(classifyIliasEvent(event("Blatt (Abgabetermin)", "https://example.org/", { allDay: true, day: "2026-12-01" }))).toBeNull();
  });
});

describe("IliasEntry.suffix", () => {
  it("keeps the cut off suffix so a registration window can be told apart", () => {
    const suffixes = byObject("grp:4636911").map((entry) => entry.suffix);

    expect(suffixes).toEqual(["Beginn der Anmeldung", "Ende der Anmeldung"]);
    expect(byObject("crs:4554745")[0].suffix).toBeNull();
  });
});
