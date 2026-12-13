import { weeklySlots } from "./uni-slots";

const lecture = (start: string, end: string, location = "V38.01") => ({
  endAt: new Date(end),
  groupName: null,
  kind: "LECTURE" as const,
  location,
  startAt: new Date(start)
});

describe("weeklySlots", () => {
  it("keeps one slot across the daylight saving change", () => {
    // 10:30 to 12:00 Berlin time on three Mondays, the clocks change on 25 October.
    const slots = weeklySlots([
      lecture("2026-10-19T08:30:00Z", "2026-10-19T10:00:00Z"),
      lecture("2026-10-26T09:30:00Z", "2026-10-26T11:00:00Z"),
      lecture("2026-11-02T09:30:00Z", "2026-11-02T11:00:00Z")
    ]);

    expect(slots).toEqual([{ endTime: "12:00", everyWeeks: 1, groupName: null, kind: "LECTURE", room: "V38.01", startTime: "10:30", weekday: 1 }]);
  });

  it("detects a slot that takes place every second week", () => {
    const slots = weeklySlots([
      lecture("2026-11-04T09:00:00Z", "2026-11-04T10:30:00Z"),
      lecture("2026-11-18T09:00:00Z", "2026-11-18T10:30:00Z"),
      lecture("2026-12-02T09:00:00Z", "2026-12-02T10:30:00Z")
    ]);

    expect(slots).toMatchObject([{ everyWeeks: 2, weekday: 3 }]);
  });

  it("separates rooms and sorts by weekday and time", () => {
    const slots = weeklySlots([
      lecture("2026-10-22T08:00:00Z", "2026-10-22T09:30:00Z", "V47.02"),
      lecture("2026-10-19T08:00:00Z", "2026-10-19T09:30:00Z"),
      lecture("2026-10-20T08:00:00Z", "2026-10-20T09:30:00Z")
    ]);

    expect(slots.map((slot) => [slot.weekday, slot.room])).toEqual([[1, "V38.01"], [2, "V38.01"], [4, "V47.02"]]);
  });
});
