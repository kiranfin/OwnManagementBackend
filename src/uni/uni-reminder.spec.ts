import { reminderFor } from "./uni-reminder";

describe("reminderFor", () => {
  it("reminds at 20:00 the evening before, in winter time", () => {
    expect(reminderFor("EVENING_BEFORE", new Date("2026-12-20T22:59:00Z"))).toEqual({
      reminderAt: new Date("2026-12-19T19:00:00Z"),
      reminderEnabled: true
    });
  });

  it("reminds at 20:00 local time in summer time too", () => {
    expect(reminderFor("EVENING_BEFORE", new Date("2026-10-18T21:59:00Z")).reminderAt).toEqual(new Date("2026-10-17T18:00:00Z"));
  });

  it("keeps 20:00 when the clocks change between the evening and the deadline", () => {
    // The deadline is 2026-10-26 00:00 (winter time), the evening before is the 25th, the day summer time ended.
    expect(reminderFor("EVENING_BEFORE", new Date("2026-10-25T23:00:00Z")).reminderAt).toEqual(new Date("2026-10-25T19:00:00Z"));
    // The deadline is 2026-03-29 12:00 (summer time began that day), the evening before was still winter time.
    expect(reminderFor("EVENING_BEFORE", new Date("2026-03-29T10:00:00Z")).reminderAt).toEqual(new Date("2026-03-28T19:00:00Z"));
  });

  it("uses plain offsets for the day and the three hours before", () => {
    const due = new Date("2026-12-20T22:59:00Z");

    expect(reminderFor("DAY_BEFORE", due).reminderAt).toEqual(new Date("2026-12-19T22:59:00Z"));
    expect(reminderFor("THREE_HOURS", due).reminderAt).toEqual(new Date("2026-12-20T19:59:00Z"));
  });

  it("switches the reminder off", () => {
    expect(reminderFor("OFF", new Date("2026-12-20T22:59:00Z"))).toEqual({ reminderAt: null, reminderEnabled: false });
  });
});
