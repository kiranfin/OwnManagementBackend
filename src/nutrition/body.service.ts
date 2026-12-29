import { BadRequestException, Injectable } from "@nestjs/common";
import { ActivityLevel, GoalType, NutritionSex, Prisma, SleepSourceMode } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ActivityDto, ActivityRangeQueryDto, RangeQueryDto } from "./dto/body.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { computeGoals, GoalInput } from "./goals";
import { GoalView } from "./nutrition.types";

const DEFAULT_WEIGHT_LIMIT = 400;
const MAX_ACTIVITY_DAYS = 400;
const DAY_MS = 86_400_000;

/** Calendar days from `from` to `to`, both counted. Days are plain YYYY-MM-DD strings, so UTC math is exact. */
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}
/** Profile fields that may be cleared with null. */
const NULLABLE_FIELDS = new Set(["heightCm", "birthYear", "sex", "targetWeightKg", "kcalOverride", "stepLengthCm"]);

export type ProfileValues = GoalInput & {
  addActivityKcal: boolean;
  brushGoalSec: number;
  brushPerDay: number;
  hotDayBonus: boolean;
  sleepGoalMin: number;
  sleepLatencyMin: number;
  sleepSource: SleepSourceMode;
  stepGoalNotify: boolean;
  targetWeightKg: number | null;
};

const DEFAULT_PROFILE: ProfileValues = {
  activity: ActivityLevel.MODERATE,
  addActivityKcal: true,
  birthYear: null,
  brushGoalSec: 120,
  brushPerDay: 2,
  carbsPct: 45,
  fatPct: 30,
  goal: GoalType.KEEP,
  heightCm: null,
  hotDayBonus: true,
  kcalOverride: null,
  proteinPct: 25,
  sex: null as NutritionSex | null,
  sleepGoalMin: 480,
  sleepLatencyMin: 0,
  sleepSource: SleepSourceMode.AUTO,
  stepGoal: 10000,
  stepGoalNotify: true,
  stepLengthCm: null,
  targetWeightKg: null,
  waterGoalMl: 2500,
  weeklyRateKg: 0.5
};

/** Everything the diary and the stats need to know about a user's goals. */
export type GoalContext = { goals: GoalView; profile: ProfileValues; saved: boolean };

/** Profile, weight and activity of the user. */
@Injectable()
export class BodyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Profile (defaults while none is saved) with the goals computed from it and the latest weight. */
  async getGoalContext(userId: string): Promise<GoalContext> {
    const [row, weight] = await Promise.all([
      this.prisma.nutritionProfile.findUnique({ where: { userId } }),
      this.prisma.weightEntry.findFirst({ orderBy: { day: "desc" }, select: { kg: true }, where: { userId } })
    ]);
    const profile: ProfileValues = row
      ? { ...DEFAULT_PROFILE, ...row }
      : DEFAULT_PROFILE;

    return { goals: computeGoals(profile, weight?.kg ?? null, new Date().getUTCFullYear()), profile, saved: row !== null };
  }

  async getProfile(userId: string) {
    const { goals, profile, saved } = await this.getGoalContext(userId);
    return { computed: goals, profile, saved };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const current = (await this.getGoalContext(userId)).profile;
    const data = Object.fromEntries(Object.entries(dto).filter(([key, value]) => value !== undefined && (value !== null || NULLABLE_FIELDS.has(key)))) as Prisma.NutritionProfileUncheckedUpdateInput;
    const shares = [dto.proteinPct ?? current.proteinPct, dto.carbsPct ?? current.carbsPct, dto.fatPct ?? current.fatPct];

    if (shares.reduce((sum, share) => sum + share, 0) !== 100) {
      throw new BadRequestException("Die Makros müssen zusammen 100 % ergeben");
    }

    await this.prisma.nutritionProfile.upsert({ create: { ...(data as Prisma.NutritionProfileUncheckedCreateInput), userId }, update: data, where: { userId } });
    return this.getProfile(userId);
  }

  listWeight(userId: string, range: RangeQueryDto, limit?: number) {
    const bounds = { gte: range.from, lte: range.to };
    const hasRange = range.from !== undefined || range.to !== undefined;

    return this.prisma.weightEntry
      .findMany({
        orderBy: { day: "desc" },
        select: { day: true, kg: true },
        take: hasRange ? undefined : (limit ?? DEFAULT_WEIGHT_LIMIT),
        where: { day: hasRange ? bounds : undefined, userId }
      })
      .then((rows) => rows.reverse());
  }

  /** One weight per day: a second value for the same day replaces the first. */
  putWeight(userId: string, day: string, kg: number) {
    return this.prisma.weightEntry.upsert({
      create: { day, kg, userId },
      select: { day: true, kg: true },
      update: { kg },
      where: { userId_day: { day, userId } }
    });
  }

  async removeWeight(userId: string, day: string) {
    await this.prisma.weightEntry.deleteMany({ where: { day, userId } });
  }

  /** Steps and active kcal of the days in the range that have any, oldest first. */
  listActivity(userId: string, range: ActivityRangeQueryDto) {
    if (daysBetween(range.from, range.to) > MAX_ACTIVITY_DAYS) {
      throw new BadRequestException(`Höchstens ${MAX_ACTIVITY_DAYS} Tage auf einmal`);
    }
    return this.prisma.activityDay.findMany({
      orderBy: { day: "asc" },
      select: { activeKcal: true, day: true, steps: true },
      where: { day: { gte: range.from, lte: range.to }, userId }
    });
  }

  putActivity(userId: string, day: string, dto: ActivityDto) {
    return this.prisma.activityDay.upsert({
      create: { ...dto, day, userId },
      select: { activeKcal: true, day: true, steps: true },
      update: dto,
      where: { userId_day: { day, userId } }
    });
  }
}
