import { Injectable, NotFoundException } from "@nestjs/common";
import { DrinkKind, EntrySource, FoodUnit, Meal, WaterEntry } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AddWaterDto } from "./dto/add-water.dto";
import { Per100, WaterEntryDto } from "./nutrition.types";
import { scaleValues } from "./food.mapper";
import { isUniqueViolation } from "./prisma-errors";

type DrinkFood = Per100 & { name: string };

/** Drinks with calories also land in the diary as a snack. Values per 100 ml. */
const KCAL_DRINKS: Partial<Record<DrinkKind, DrinkFood>> = {
  JUICE: { carbs: 10.5, fat: 0.1, kcal: 45, name: "Saft", protein: 0.5 },
  MILK: { carbs: 4.8, fat: 1.5, kcal: 47, name: "Milch", protein: 3.4 },
  SODA: { carbs: 10.4, fat: 0, kcal: 42, name: "Limonade", protein: 0 }
};

/** Fixed fields of the snack entry that a calorie drink creates. */
const DRINK_ENTRY = { meal: Meal.SNACK, source: EntrySource.DRINK, unit: FoodUnit.ML };

export function toWaterDto(entry: WaterEntry): WaterEntryDto {
  return { createdAt: entry.createdAt.toISOString(), day: entry.day, id: entry.id, kind: entry.kind, ml: entry.ml };
}

/** Drinks of a day. JUICE, SODA and MILK also create a diary entry and remove it again with the drink. */
@Injectable()
export class WaterService {
  constructor(private readonly prisma: PrismaService) {}

  async add(userId: string, dto: AddWaterDto) {
    const existing = await this.prisma.waterEntry.findUnique({ where: { userId_clientId: { clientId: dto.clientId, userId } } });
    if (existing) return toWaterDto(existing);

    try {
      return toWaterDto(await this.create(userId, dto));
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // A replay raced with the first request: the entry exists now.
      const created = await this.prisma.waterEntry.findUniqueOrThrow({ where: { userId_clientId: { clientId: dto.clientId, userId } } });
      return toWaterDto(created);
    }
  }

  async remove(userId: string, id: string) {
    const entry = await this.prisma.waterEntry.findFirst({ where: { id, userId } });
    if (!entry) throw new NotFoundException("Eintrag nicht gefunden");

    await this.prisma.$transaction([
      this.prisma.waterEntry.delete({ where: { id } }),
      this.prisma.diaryEntry.deleteMany({ where: { id: entry.diaryEntryId ?? "", userId } })
    ]);
  }

  private create(userId: string, dto: AddWaterDto) {
    const drink = KCAL_DRINKS[dto.kind];
    const { clientId, day, kind, ml } = dto;
    if (!drink) return this.prisma.waterEntry.create({ data: { clientId, day, kind, ml, userId } });

    return this.prisma.$transaction(async (tx) => {
      const diaryEntry = await tx.diaryEntry.create({
        data: { ...scaleValues(drink, ml), ...DRINK_ENTRY, amount: ml, clientId: `water:${clientId}`, day, name: drink.name, userId }
      });
      return tx.waterEntry.create({ data: { clientId, day, diaryEntryId: diaryEntry.id, kind, ml, userId } });
    });
  }
}
