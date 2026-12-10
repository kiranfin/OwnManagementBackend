import { Injectable, NotFoundException } from "@nestjs/common";
import { DiaryEntry, Meal, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { BodyService } from "./body.service";
import { CanteenEntryDto } from "./dto/canteen-entry.dto";
import { CopyEntriesDto } from "./dto/copy-entries.dto";
import { CreateEntryDto } from "./dto/create-entry.dto";
import { UpdateEntryDto } from "./dto/update-entry.dto";
import { toEntryDto } from "./entry.mapper";
import { scaleValues } from "./food.mapper";
import { FoodsService } from "./foods.service";
import { dayBudget } from "./goals";
import { MacroTotals, MEALS } from "./nutrition.types";
import { isUniqueViolation } from "./prisma-errors";
import { toWaterDto } from "./water.service";

const ZERO_TOTALS: MacroTotals = { carbs: 0, fat: 0, kcal: 0, protein: 0 };

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function addTotals(sum: MacroTotals, entry: MacroTotals): MacroTotals {
  return { carbs: round(sum.carbs + entry.carbs), fat: round(sum.fat + entry.fat), kcal: round(sum.kcal + entry.kcal), protein: round(sum.protein + entry.protein) };
}

/** The diary: one day with its entries, and every change to them. */
@Injectable()
export class DiaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly foods: FoodsService,
    private readonly body: BodyService
  ) {}

  /** Everything the diary, the Heute widget and the homescreen widgets show for one day. */
  async getDay(userId: string, day: string) {
    const [entries, water, activity, context] = await Promise.all([
      this.prisma.diaryEntry.findMany({ orderBy: { createdAt: "asc" }, where: { day, userId } }),
      this.prisma.waterEntry.findMany({ orderBy: { createdAt: "asc" }, where: { day, userId } }),
      this.prisma.activityDay.findUnique({ select: { activeKcal: true, steps: true }, where: { userId_day: { day, userId } } }),
      this.body.getGoalContext(userId)
    ]);
    const { goals, profile } = context;

    return {
      activity,
      budget: dayBudget(goals.kcalGoal, activity?.activeKcal ?? 0, profile.addActivityKcal),
      day,
      goal: {
        ...goals.macroGrams,
        addActivityKcal: profile.addActivityKcal,
        hotDayBonus: profile.hotDayBonus,
        kcal: goals.kcalGoal,
        stepGoalNotify: profile.stepGoalNotify,
        stepLengthCm: goals.stepLengthCm,
        steps: goals.stepGoal,
        waterMl: goals.waterGoalMl
      },
      meals: MEALS.map((meal) => {
        const mealEntries = entries.filter((entry) => entry.meal === meal);
        return { entries: mealEntries.map(toEntryDto), kcal: round(mealEntries.reduce((sum, entry) => sum + entry.kcal, 0)), meal };
      }),
      profileSaved: context.saved,
      totals: entries.reduce<MacroTotals>(addTotals, ZERO_TOTALS),
      water: { entries: water.map(toWaterDto), totalMl: water.reduce((sum, entry) => sum + entry.ml, 0) }
    };
  }

  async createEntry(userId: string, dto: CreateEntryDto) {
    const existing = await this.findByClientId(userId, dto.clientId);
    if (existing) return toEntryDto(existing);

    const food = await this.foods.resolve(userId, dto);
    return this.createOnce(userId, dto.clientId, {
      ...scaleValues(food, dto.amount),
      amount: dto.amount,
      brand: food.brand,
      clientId: dto.clientId,
      day: dto.day,
      foodId: food.id,
      meal: dto.meal,
      name: food.name,
      portionLabel: dto.portionLabel,
      unit: food.unit,
      userId
    });
  }

  /** A canteen dish: no stored food, the values come from the menu. */
  async createCanteenEntry(userId: string, dto: CanteenEntryDto) {
    const existing = await this.findByClientId(userId, dto.clientId);
    if (existing) return toEntryDto(existing);

    return this.createOnce(userId, dto.clientId, {
      ...scaleValues(dto.per100, dto.amount),
      amount: dto.amount,
      clientId: dto.clientId,
      day: dto.day,
      meal: dto.meal,
      name: dto.name,
      source: "CANTEEN",
      userId
    });
  }

  /** Changes amount, meal or day. The values scale with the amount, so the snapshot stays consistent. */
  async updateEntry(userId: string, id: string, dto: UpdateEntryDto) {
    const entry = await this.findOwn(userId, id);
    const ratio = dto.amount === undefined ? 1 : dto.amount / entry.amount;
    const day = dto.day ?? entry.day;
    const amount = dto.amount ?? entry.amount;

    const [updated] = await this.prisma.$transaction([
      this.prisma.diaryEntry.update({
        data: {
          amount,
          carbs: round(entry.carbs * ratio),
          day,
          fat: round(entry.fat * ratio),
          kcal: round(entry.kcal * ratio),
          meal: dto.meal,
          protein: round(entry.protein * ratio)
        },
        where: { id }
      }),
      // A drink keeps its water entry in step.
      this.prisma.waterEntry.updateMany({ data: { day, ml: Math.round(amount) }, where: { diaryEntryId: id } })
    ]);
    return toEntryDto(updated);
  }

  async removeEntry(userId: string, id: string) {
    await this.findOwn(userId, id);
    await this.prisma.$transaction([this.prisma.waterEntry.deleteMany({ where: { diaryEntryId: id } }), this.prisma.diaryEntry.delete({ where: { id } })]);
  }

  /** Copies entries (also from other days) to a day and meal. The copies are plain food entries. */
  async copyEntries(userId: string, dto: CopyEntriesDto) {
    const entries = await this.prisma.diaryEntry.findMany({ orderBy: { createdAt: "asc" }, where: { id: { in: dto.entryIds }, userId } });
    if (entries.length === 0) throw new NotFoundException("Einträge nicht gefunden");

    const created = await this.prisma.diaryEntry.createManyAndReturn({
      data: entries.map((entry) => ({
        amount: entry.amount,
        brand: entry.brand,
        carbs: entry.carbs,
        clientId: randomUUID(),
        comboId: entry.comboId,
        day: dto.toDay,
        fat: entry.fat,
        foodId: entry.foodId,
        kcal: entry.kcal,
        meal: dto.toMeal,
        name: entry.name,
        portionLabel: entry.portionLabel,
        protein: entry.protein,
        source: entry.source === "DRINK" ? "FOOD" : entry.source,
        unit: entry.unit,
        userId
      }))
    });
    return created.map(toEntryDto);
  }

  async clearMeal(userId: string, day: string, meal: Meal) {
    const ids = (await this.prisma.diaryEntry.findMany({ select: { id: true }, where: { day, meal, userId } })).map((entry) => entry.id);
    const [, removed] = await this.prisma.$transaction([
      this.prisma.waterEntry.deleteMany({ where: { diaryEntryId: { in: ids } } }),
      this.prisma.diaryEntry.deleteMany({ where: { id: { in: ids } } })
    ]);
    return { deleted: removed.count };
  }

  private findByClientId(userId: string, clientId: string) {
    return this.prisma.diaryEntry.findUnique({ where: { userId_clientId: { clientId, userId } } });
  }

  /** Creates an entry. A replay that raced with the first request returns the stored entry instead of failing. */
  private async createOnce(userId: string, clientId: string, data: Prisma.DiaryEntryUncheckedCreateInput) {
    try {
      return toEntryDto(await this.prisma.diaryEntry.create({ data }));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return toEntryDto(await this.prisma.diaryEntry.findUniqueOrThrow({ where: { userId_clientId: { clientId, userId } } }));
    }
  }

  private async findOwn(userId: string, id: string): Promise<DiaryEntry> {
    const entry = await this.prisma.diaryEntry.findFirst({ where: { id, userId } });
    if (!entry) throw new NotFoundException("Eintrag nicht gefunden");
    return entry;
  }
}
