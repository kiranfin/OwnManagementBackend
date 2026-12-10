import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { BodyService } from "./body.service";
import { addDays, daysBetween, listDays } from "./day";
import { dayBudget, isInGoal } from "./goals";

const MAX_RANGE_DAYS = 366;
/** How far back the streak looks. A streak never gets longer than this. */
const STREAK_LOOKBACK_DAYS = 400;

function round(value: number) {
  return Math.round(value * 10) / 10;
}

/**
 * Consecutive logged days up to `today`. Today counts once it has an entry, an empty today does not
 * break the streak yet, so the count runs up to yesterday.
 */
export function computeStreak(loggedDays: ReadonlySet<string>, today: string) {
  let cursor = loggedDays.has(today) ? today : addDays(today, -1);
  let count = 0;

  while (loggedDays.has(cursor)) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}

/** Per day numbers, averages and the streak for the history screen. */
@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly body: BodyService
  ) {}

  async getStats(userId: string, from: string | undefined, to: string | undefined) {
    if (!from || !to || from > to || daysBetween(from, to) >= MAX_RANGE_DAYS) {
      throw new BadRequestException("Ungültiger Zeitraum");
    }

    const range = { gte: from, lte: to };
    const [eaten, water, activity, context, logged] = await Promise.all([
      this.prisma.diaryEntry.groupBy({ _sum: { carbs: true, fat: true, kcal: true, protein: true }, by: ["day"], where: { day: range, userId } }),
      this.prisma.waterEntry.groupBy({ _sum: { ml: true }, by: ["day"], where: { day: range, userId } }),
      this.prisma.activityDay.findMany({ select: { activeKcal: true, day: true }, where: { day: range, userId } }),
      this.body.getGoalContext(userId),
      this.prisma.diaryEntry.findMany({ distinct: ["day"], select: { day: true }, where: { day: { gte: addDays(to, -STREAK_LOOKBACK_DAYS), lte: to }, userId } })
    ]);
    const eatenByDay = new Map(eaten.map((row) => [row.day, row._sum]));
    const waterByDay = new Map(water.map((row) => [row.day, row._sum.ml ?? 0]));
    const activeByDay = new Map(activity.map((row) => [row.day, row.activeKcal]));
    const { goals, profile } = context;

    const days = listDays(from, to).map((day) => {
      const sums = eatenByDay.get(day);
      const kcal = round(sums?.kcal ?? 0);
      const goal = dayBudget(goals.kcalGoal, activeByDay.get(day) ?? 0, profile.addActivityKcal);

      return {
        carbs: round(sums?.carbs ?? 0),
        day,
        fat: round(sums?.fat ?? 0),
        goal,
        inGoal: isInGoal(kcal, goal, sums !== undefined),
        kcal,
        protein: round(sums?.protein ?? 0),
        waterMl: waterByDay.get(day) ?? 0
      };
    });
    const loggedDays = days.filter((day) => eatenByDay.has(day.day));
    const average = (pick: (day: (typeof days)[number]) => number, source = loggedDays) =>
      source.length === 0 ? 0 : Math.round(source.reduce((sum, day) => sum + pick(day), 0) / source.length);

    return {
      averages: {
        carbs: average((day) => day.carbs),
        daysInGoal: days.filter((day) => day.inGoal).length,
        daysLogged: loggedDays.length,
        fat: average((day) => day.fat),
        kcal: average((day) => day.kcal),
        protein: average((day) => day.protein),
        waterMl: average((day) => day.waterMl, days.filter((day) => day.waterMl > 0))
      },
      days,
      streak: computeStreak(new Set(logged.map((row) => row.day)), to)
    };
  }
}
