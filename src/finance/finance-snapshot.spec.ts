import { FinanceAccountKind } from "@prisma/client";
import { dayKey, deltaBpOf, deltaOf, pointsForRange, shiftDay, snapshotTotals, withLiveTotal } from "./finance-snapshot";

describe("snapshot math", () => {
  it("takes the day of the app's time zone, not of UTC", () => {
    expect(dayKey(new Date("2026-12-19T23:30:00Z"), "Europe/Berlin")).toBe("2026-12-20");
    expect(dayKey(new Date("2026-12-19T22:30:00Z"), "Europe/Berlin")).toBe("2026-12-19");
  });

  it("steps days across month and year ends", () => {
    expect(shiftDay("2027-01-02", -7)).toBe("2026-12-26");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("sums accounts into giro, depot and cash", () => {
    const totals = snapshotTotals([
      { balanceCents: 234817, kind: FinanceAccountKind.GIRO },
      { balanceCents: 50000, kind: FinanceAccountKind.SAVINGS },
      { balanceCents: 1490255, kind: FinanceAccountKind.DEPOT },
      { balanceCents: 31240, kind: FinanceAccountKind.CASH },
      { balanceCents: null, kind: FinanceAccountKind.CARD }
    ]);

    expect(totals).toEqual({ cashCents: 31240, depotCents: 1490255, giroCents: 284817, totalCents: 1806312 });
  });

  const rows = [
    { day: "2026-12-19", totalCents: 1800 },
    { day: "2026-12-12", totalCents: 1700 },
    { day: "2026-12-05", totalCents: 1650 },
    { day: "2026-06-01", totalCents: 1000 },
    { day: "2025-12-18", totalCents: 500 }
  ];

  it("cuts a range from today back and sorts oldest first", () => {
    expect(pointsForRange(rows, "1W", "2026-12-19").map((row) => row.day)).toEqual(["2026-12-12", "2026-12-19"]);
    expect(pointsForRange(rows, "1M", "2026-12-19").map((row) => row.day)).toEqual(["2026-12-05", "2026-12-12", "2026-12-19"]);
    expect(pointsForRange(rows, "1J", "2026-12-19").map((row) => row.day)).toEqual(["2026-06-01", "2026-12-05", "2026-12-12", "2026-12-19"]);
  });

  it("measures the change from the first to the last point", () => {
    expect(deltaOf(pointsForRange(rows, "1M", "2026-12-19"))).toBe(150);
  });

  it("has no change while there is a single point", () => {
    expect(deltaOf([{ day: "2026-12-19", totalCents: 1 }])).toBeNull();
    expect(deltaOf([])).toBeNull();
    expect(deltaBpOf([{ day: "2026-12-19", totalCents: 1 }])).toBeNull();
  });

  it("gives the change in basis points of the first point, and none from a start of zero", () => {
    expect(deltaBpOf([{ day: "2026-12-01", totalCents: 100000 }, { day: "2026-12-19", totalCents: 106070 }])).toBe(607);
    expect(deltaBpOf([{ day: "2026-12-01", totalCents: 0 }, { day: "2026-12-19", totalCents: 5 }])).toBeNull();
  });
});

describe("withLiveTotal", () => {
  it("replaces today's snapshot with the live total", () => {
    expect(withLiveTotal([{ day: "2026-12-18", totalCents: 1 }, { day: "2026-12-19", totalCents: 2 }], "2026-12-19", 9)).toEqual([
      { day: "2026-12-18", totalCents: 1 },
      { day: "2026-12-19", totalCents: 9 }
    ]);
  });

  it("adds today when no sync ran yet", () => {
    expect(withLiveTotal([{ day: "2026-12-18", totalCents: 1 }], "2026-12-19", 9)).toHaveLength(2);
  });
});
