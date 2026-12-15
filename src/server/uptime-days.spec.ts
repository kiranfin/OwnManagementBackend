import { buildUptimeDays, dayKey, UPTIME_DAYS } from "./uptime-days";

const zone = "Europe/Berlin";
const now = new Date("2026-12-16T12:00:00Z");

const row = (day: string, checks: number, okChecks: number, slowChecks = 0) => ({ checks, day: new Date(`${day}T00:00:00Z`), okChecks, slowChecks });

describe("dayKey", () => {
  it("cuts the day in the given zone", () => {
    expect(dayKey(new Date("2026-12-16T23:30:00Z"), zone)).toBe("2026-12-17");
    expect(dayKey(new Date("2026-12-16T22:30:00Z"), "UTC")).toBe("2026-12-16");
  });
});

describe("buildUptimeDays", () => {
  it("returns 30 days, oldest first, ending today", () => {
    const days = buildUptimeDays([], now, zone);

    expect(days).toHaveLength(UPTIME_DAYS);
    expect(days[0].day).toBe("2026-11-17");
    expect(days[29].day).toBe("2026-12-16");
    expect(days.every((day) => day.state === "none" && day.uptime === null)).toBe(true);
  });

  it("sums all services of a day and grades it", () => {
    const days = buildUptimeDays(
      [row("2026-12-16", 100, 100), row("2026-12-16", 100, 100), row("2026-12-15", 1000, 996), row("2026-12-14", 1000, 900), row("2026-12-13", 100, 100, 20)],
      now,
      zone
    );
    const byDay = Object.fromEntries(days.map((day) => [day.day, day]));

    expect(byDay["2026-12-16"]).toMatchObject({ state: "ok", uptime: 100 });
    expect(byDay["2026-12-15"]).toMatchObject({ state: "slow", uptime: 99.6 });
    expect(byDay["2026-12-14"]).toMatchObject({ state: "fail", uptime: 90 });
    expect(byDay["2026-12-13"]).toMatchObject({ state: "slow", uptime: 100 });
  });
});
