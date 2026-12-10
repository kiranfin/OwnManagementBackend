import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ComboItemDto, CreateComboDto, LogComboDto } from "./dto/combo.dto";
import { toEntryDto } from "./entry.mapper";
import { FOOD_INCLUDE, scaleValues, toFoodDto } from "./food.mapper";
import { FoodsService } from "./foods.service";
import { MacroTotals } from "./nutrition.types";

const COMBO_INCLUDE = { items: { include: { food: { include: FOOD_INCLUDE } }, orderBy: { position: "asc" } } } satisfies Prisma.ComboInclude;
type ComboRow = Prisma.ComboGetPayload<{ include: typeof COMBO_INCLUDE }>;

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function toComboDto(combo: ComboRow) {
  const totals = combo.items.reduce<MacroTotals>(
    (sum, item) => {
      const values = scaleValues(item.food, item.amount);
      return { carbs: sum.carbs + values.carbs, fat: sum.fat + values.fat, kcal: sum.kcal + values.kcal, protein: sum.protein + values.protein };
    },
    { carbs: 0, fat: 0, kcal: 0, protein: 0 }
  );
  const perServing = (value: number) => round(value / combo.servings);

  return {
    id: combo.id,
    items: combo.items.map((item) => ({ amount: item.amount, food: toFoodDto(item.food, false), portionLabel: item.portionLabel })),
    name: combo.name,
    perServing: { carbs: perServing(totals.carbs), fat: perServing(totals.fat), kcal: perServing(totals.kcal), protein: perServing(totals.protein) },
    servings: combo.servings,
    totals: { carbs: round(totals.carbs), fat: round(totals.fat), kcal: round(totals.kcal), protein: round(totals.protein) }
  };
}

/** Saved meals. Logging one writes a diary entry per item, so every item stays editable. */
@Injectable()
export class CombosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly foods: FoodsService
  ) {}

  async list(userId: string) {
    const combos = await this.prisma.combo.findMany({ include: COMBO_INCLUDE, orderBy: { name: "asc" }, where: { userId } });
    return combos.map(toComboDto);
  }

  async create(userId: string, dto: CreateComboDto) {
    const items = await this.itemRows(userId, dto.items);
    const combo = await this.prisma.combo.create({ data: { items: { create: items }, name: dto.name, servings: dto.servings, userId }, include: COMBO_INCLUDE });
    return toComboDto(combo);
  }

  /** Replaces name, servings and items. The old items go first: Prisma runs `create` before `deleteMany` in one nested write and would delete the new items too. */
  async update(userId: string, id: string, dto: CreateComboDto) {
    await this.findOwn(userId, id);
    const items = await this.itemRows(userId, dto.items);
    const [, combo] = await this.prisma.$transaction([
      this.prisma.comboItem.deleteMany({ where: { comboId: id } }),
      this.prisma.combo.update({ data: { items: { create: items }, name: dto.name, servings: dto.servings }, include: COMBO_INCLUDE, where: { id } })
    ]);
    return toComboDto(combo);
  }

  async remove(userId: string, id: string) {
    await this.findOwn(userId, id);
    await this.prisma.combo.delete({ where: { id } });
  }

  /** Logs the portions eaten. A replay with the same clientId returns the entries of the first call. */
  async log(userId: string, id: string, dto: LogComboDto) {
    const combo = await this.findOwn(userId, id);
    const firstClientId = `${dto.clientId}:0`;
    const existing = await this.prisma.diaryEntry.findMany({ orderBy: { createdAt: "asc" }, where: { clientId: { startsWith: `${dto.clientId}:` }, userId } });
    if (existing.length > 0 && existing.some((entry) => entry.clientId === firstClientId)) return existing.map(toEntryDto);

    const factor = (dto.portions ?? 1) / combo.servings;
    const created = await this.prisma.diaryEntry.createManyAndReturn({
      data: combo.items.map((item, index) => {
        const amount = round(item.amount * factor);
        return {
          ...scaleValues(item.food, amount),
          amount,
          brand: item.food.brand,
          clientId: `${dto.clientId}:${index}`,
          comboId: combo.id,
          day: dto.day,
          foodId: item.foodId,
          meal: dto.meal,
          name: item.food.name,
          source: "COMBO" as const,
          unit: item.food.unit,
          userId
        };
      })
    });
    return created.map(toEntryDto);
  }

  private async findOwn(userId: string, id: string) {
    const combo = await this.prisma.combo.findFirst({ include: COMBO_INCLUDE, where: { id, userId } });
    if (!combo) throw new NotFoundException("Kombi nicht gefunden");
    return combo;
  }

  private itemRows(userId: string, items: ComboItemDto[]) {
    return Promise.all(
      items.map(async (item, position) => {
        const food = await this.foods.resolve(userId, item);
        return { amount: item.amount, foodId: food.id, portionLabel: item.portionLabel, position };
      })
    );
  }
}
