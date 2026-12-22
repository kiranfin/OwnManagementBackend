import { assignSlots, LectureDate, SlotLecture } from "./lecture-slots";
import { semesterOf } from "./lecture-semester";

const ZONE = "Europe/Berlin";

const date = (uid: string, day: string, hour = "10"): LectureDate => ({
  endAt: new Date(`${day}T${hour}:30:00Z`),
  startAt: new Date(`${day}T${hour}:00:00Z`),
  uid
});
const DATES = [date("a", "2026-10-12"), date("b", "2026-10-19"), date("c", "2026-10-26"), date("d", "2026-11-02"), date("e", "2026-11-09")];

const lectures = (count: number, changes: Record<number, Partial<SlotLecture>> = {}): SlotLecture[] =>
  Array.from({ length: count }, (_, index) => ({ date: null, id: `l${index + 1}`, pinCarries: false, pinUid: null, ...changes[index + 1] }));

/** `a:l1` for a filled slot, `a:-` for an empty one. */
function run(input: SlotLecture[], dates = DATES) {
  const { slots, undated } = assignSlots(input, dates, ZONE);

  return {
    slots: slots.map((slot) => `${dates.find((entry) => entry.startAt === slot.startAt)?.uid ?? "day"}:${slot.lecture?.id ?? "-"}`),
    undated: undated.map((lecture) => lecture.id)
  };
}

describe("assignSlots", () => {
  it("counts the lectures onto the dates", () => {
    expect(run(lectures(5))).toEqual({ slots: ["a:l1", "b:l2", "c:l3", "d:l4", "e:l5"], undated: [] });
  });

  it("keeps the dates behind the last lecture as empty slots", () => {
    expect(run(lectures(3))).toEqual({ slots: ["a:l1", "b:l2", "c:l3", "d:-", "e:-"], undated: [] });
  });

  it("lists lectures without a date left as undated", () => {
    expect(run(lectures(7))).toMatchObject({ undated: ["l6", "l7"] });
  });

  it("shows every date when there is no lecture, and every lecture as undated when there is no date", () => {
    expect(run([], DATES.slice(0, 2))).toEqual({ slots: ["a:-", "b:-"], undated: [] });
    expect(run(lectures(2), [])).toEqual({ slots: [], undated: ["l1", "l2"] });
  });

  it("uses the day of Study, goes on behind it and leaves the skipped date out", () => {
    expect(run(lectures(3, { 2: { date: "2026-10-26" } }))).toEqual({ slots: ["a:l1", "c:l2", "d:l3", "e:-"], undated: [] });
  });

  it("gives a day without a C@MPUS date its own slot without an end", () => {
    const { slots } = assignSlots(lectures(3, { 2: { date: "2026-10-21" } }), DATES, ZONE);

    expect(slots.map((slot) => slot.lecture?.id ?? slot.key)).toEqual(["l1", "l2", "l3", "d", "e"]);
    // Midnight in Berlin, still summer time.
    expect(slots[1]).toMatchObject({ endAt: null, startAt: new Date("2026-10-20T22:00:00Z") });
  });

  it("puts two lectures of one day on its two dates", () => {
    const twice = [date("a", "2026-10-12", "08"), date("b", "2026-10-12", "12"), date("c", "2026-10-19")];

    expect(run(lectures(2, { 1: { date: "2026-10-12" }, 2: { date: "2026-10-12" } }), twice)).toEqual({ slots: ["a:l1", "b:l2", "c:-"], undated: [] });
  });

  it("moves only the pinned lecture without carrying, two lectures can share a date", () => {
    expect(run(lectures(4, { 2: { pinUid: "c" } }))).toEqual({ slots: ["a:l1", "c:l2", "c:l3", "d:l4", "e:-"], undated: [] });
  });

  it("moves the following lectures with a carrying pin", () => {
    expect(run(lectures(4, { 2: { pinCarries: true, pinUid: "c" } }))).toEqual({ slots: ["a:l1", "c:l2", "d:l3", "e:l4"], undated: [] });
  });

  it("marks a pinned lecture and ignores a pin on a date that is gone", () => {
    const { slots } = assignSlots(lectures(2, { 1: { pinUid: "gone" }, 2: { pinUid: "c" } }), DATES, ZONE);

    expect(slots.filter((slot) => slot.lecture).map((slot) => [slot.lecture?.id, slot.lecture?.pinned])).toEqual([
      ["l1", false],
      ["l2", true]
    ]);
  });
});

describe("semesterOf", () => {
  const range = (now: string) => {
    const { from, to } = semesterOf(new Date(now), ZONE);
    return [from.toISOString(), to.toISOString()];
  };

  it("spans October to March across the year", () => {
    const winter = ["2026-09-30T22:00:00.000Z", "2027-03-31T22:00:00.000Z"];

    expect(range("2026-10-01T00:00:00+02:00")).toEqual(winter);
    expect(range("2027-03-31T23:00:00+02:00")).toEqual(winter);
  });

  it("spans April to September", () => {
    expect(range("2027-04-01T00:30:00+02:00")).toEqual(["2027-03-31T22:00:00.000Z", "2027-09-30T22:00:00.000Z"]);
  });
});
