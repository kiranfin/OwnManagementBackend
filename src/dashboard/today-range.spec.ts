import { todayRange } from "./today-range";

describe("todayRange", () => {
  it("uses the day of the zone, not the UTC day", () => {
    // 23:30 in Berlin (CET) is 22:30 UTC, still the same day. 00:30 in Berlin on the 2nd is 23:30 UTC on the 1st.
    const range = todayRange(new Date("2026-01-01T23:30:00.000Z"), "Europe/Berlin");

    expect(range.date).toBe("2026-01-02");
    expect(range.start.toISOString()).toBe("2026-01-01T23:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-01-02T22:59:59.999Z");
  });

  it("handles a summer day", () => {
    const range = todayRange(new Date("2026-07-10T10:00:00.000Z"), "Europe/Berlin");

    expect(range.date).toBe("2026-07-10");
    expect(range.start.toISOString()).toBe("2026-07-09T22:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-07-10T21:59:59.999Z");
  });

  it("keeps a daylight saving day at its real length", () => {
    const range = todayRange(new Date("2026-03-29T12:00:00.000Z"), "Europe/Berlin");

    expect(range.start.toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-03-29T21:59:59.999Z");
  });
});
