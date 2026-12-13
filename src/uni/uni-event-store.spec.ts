import { EventRow, keepEdits, StoredEvent } from "./uni-event-store";

const row = (uid: string, overrides: Partial<EventRow> = {}): EventRow => ({
  courseId: "course-1",
  endAt: new Date("2027-03-04T12:00:00Z"),
  groupName: null,
  iliasObject: null,
  kind: "EXAM",
  location: "V 38.01",
  possibleDeadline: false,
  source: "CAMPUS",
  startAt: new Date("2027-03-04T10:00:00Z"),
  title: "Komplexität",
  uid,
  ...overrides
});

const stored = (uid: string, edited: boolean, overrides: Partial<EventRow> = {}): StoredEvent => ({ ...row(uid, overrides), edited, id: `id-${uid}` });

describe("keepEdits", () => {
  it("puts the start, end and place of an edited date back over what the feed says", () => {
    const own = { endAt: new Date("2027-03-05T14:00:00Z"), location: "Audimax", startAt: new Date("2027-03-05T12:00:00Z") };
    const result = keepEdits([row("a", { title: "Neuer Titel" })], [stored("a", true, own)]);

    expect(result[0]).toMatchObject({ ...own, title: "Neuer Titel" });
  });

  it("leaves dates alone that were not edited", () => {
    const incoming = [row("a"), row("b")];

    expect(keepEdits(incoming, [stored("a", false, { location: "anders" })])).toEqual(incoming);
  });
});
