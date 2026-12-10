import { PrismaService } from "../prisma/prisma.service";
import { BodyService } from "./body.service";
import { computeStreak, StatsService } from "./stats.service";

describe("computeStreak", () => {
  it("counts consecutive days up to yesterday when today is still empty", () => {
    expect(computeStreak(new Set(["2026-12-06", "2026-12-07", "2026-12-08"]), "2026-12-09")).toBe(3);
  });

  it("counts today once it has an entry", () => {
    expect(computeStreak(new Set(["2026-12-07", "2026-12-08", "2026-12-09"]), "2026-12-09")).toBe(3);
  });

  it("stops at the first gap and is zero without a recent entry", () => {
    expect(computeStreak(new Set(["2026-12-05", "2026-12-08"]), "2026-12-09")).toBe(1);
    expect(computeStreak(new Set(["2026-12-01"]), "2026-12-09")).toBe(0);
  });
});

describe("StatsService", () => {
  const context = { goals: { kcalGoal: 2000 }, profile: { addActivityKcal: true } };

  function setup() {
    const prisma = {
      activityDay: { findMany: jest.fn().mockResolvedValue([{ activeKcal: 200, day: "2026-12-08" }]) },
      diaryEntry: {
        findMany: jest.fn().mockResolvedValue([{ day: "2026-12-08" }, { day: "2026-12-07" }]),
        groupBy: jest.fn().mockResolvedValue([
          { _sum: { carbs: 200, fat: 60, kcal: 2100, protein: 100 }, day: "2026-12-07" },
          { _sum: { carbs: 200, fat: 60, kcal: 2100, protein: 100 }, day: "2026-12-08" }
        ])
      },
      waterEntry: { groupBy: jest.fn().mockResolvedValue([{ _sum: { ml: 2000 }, day: "2026-12-07" }]) }
    };
    const body = { getGoalContext: jest.fn().mockResolvedValue(context) };
    return new StatsService(prisma as unknown as PrismaService, body as unknown as BodyService);
  }

  it("marks days in goal against the day budget and averages only logged days", async () => {
    const stats = await setup().getStats("u1", "2026-12-07", "2026-12-09");

    expect(stats.days.map((day) => [day.day, day.goal, day.inGoal])).toEqual([["2026-12-07", 2000, true], ["2026-12-08", 2200, true], ["2026-12-09", 2000, false]]);
    expect(stats.averages).toMatchObject({ daysInGoal: 2, daysLogged: 2, kcal: 2100, waterMl: 2000 });
    expect(stats.streak).toBe(2);
  });

  it("rejects a missing, reversed or too long range", async () => {
    const service = setup();

    await expect(service.getStats("u1", undefined, "2026-12-09")).rejects.toThrow("Ungültiger Zeitraum");
    await expect(service.getStats("u1", "2026-12-09", "2026-12-01")).rejects.toThrow("Ungültiger Zeitraum");
    await expect(service.getStats("u1", "2025-01-01", "2026-12-09")).rejects.toThrow("Ungültiger Zeitraum");
  });
});
