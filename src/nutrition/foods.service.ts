import { BadRequestException, HttpException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { FOOD_INCLUDE, FoodRow, parsedToDto, toFoodDto } from "./food.mapper";
import { FoodDto, FoodSearchResult, RecentFoodDto } from "./nutrition.types";
import { OffClient } from "./off.client";
import { ParsedFood } from "./off.parser";

const RECENT_DAYS = 30;
const RECENT_SCAN_ROWS = 300;
const LOCAL_SEARCH_ROWS = 30;
const SEARCH_RESULT_MAX = 20;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const OFF_PREFIX = "off:";

/** A reference to a food: a stored id or an Open Food Facts code. */
export type FoodRef = { foodId?: string; offCode?: string };

/** Search, lookup, favorites and recents. Own foods are in `CustomFoodsService`. */
@Injectable()
export class FoodsService {
  private readonly logger = new Logger(FoodsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly off: OffClient
  ) {}

  /** The stored food for a reference. Open Food Facts products are stored on first use. */
  async resolve(userId: string, ref: FoodRef): Promise<FoodRow> {
    if (ref.foodId) {
      const food = await this.prisma.food.findFirst({ include: FOOD_INCLUDE, where: { id: ref.foodId, OR: [{ userId: null }, { userId }] } });
      if (!food) throw new NotFoundException("Lebensmittel nicht gefunden");
      return food;
    }

    if (ref.offCode) {
      const stored = await this.prisma.food.findUnique({ include: FOOD_INCLUDE, where: { offCode: ref.offCode } });
      if (stored) return stored;

      const parsed = await this.off.getProduct(ref.offCode);
      if (!parsed) throw new NotFoundException("Kenne ich noch nicht");
      return this.storeOff(parsed);
    }

    throw new BadRequestException("foodId oder offCode fehlt");
  }

  async search(userId: string, query: string, page: number): Promise<FoodSearchResult> {
    const local = page === 1 ? await this.searchLocal(userId, query) : [];
    let offFoods: ParsedFood[] = [];
    let hasMore = false;
    let offError: string | null = null;

    try {
      const result = await this.off.search(query, page);
      offFoods = result.foods;
      hasMore = result.hasMore;
    } catch (error) {
      // Our own foods are still useful when Open Food Facts is down or the budget is used up.
      if (!(error instanceof HttpException) || local.length === 0) throw error;
      this.logger.warn(`Search without Open Food Facts: ${error.message}`);
      offError = error.message;
    }

    const stored = await this.prisma.food.findMany({ include: FOOD_INCLUDE, where: { offCode: { in: offFoods.map((food) => food.offCode) } } });
    const storedByCode = new Map(stored.map((food) => [food.offCode, food]));
    const favorites = await this.favoriteIds(userId, [...local, ...stored].map((food) => food.id));
    const offItems = offFoods.map((parsed) => {
      const row = storedByCode.get(parsed.offCode);
      return parsedToDto(parsed, row, row ? favorites.has(row.id) : false);
    });

    return { hasMore, items: [...local.map((food) => toFoodDto(food, favorites.has(food.id))), ...offItems], offError };
  }

  /** Own or stored food with this barcode first, then Open Food Facts. 404 when nobody knows it. */
  async byBarcode(userId: string, code: string): Promise<FoodDto> {
    const own = await this.prisma.food.findFirst({ include: FOOD_INCLUDE, where: { barcode: code, userId } });
    const food = own ?? (await this.resolve(userId, { offCode: code }));
    const favorites = await this.favoriteIds(userId, [food.id]);

    return toFoodDto(food, favorites.has(food.id));
  }

  /** Distinct foods of the last 30 days, newest first, with the amount used last time. */
  async recent(userId: string, limit: number): Promise<RecentFoodDto[]> {
    const since = new Date(Date.now() - RECENT_DAYS * MS_PER_DAY);
    const rows = await this.prisma.diaryEntry.findMany({
      orderBy: { createdAt: "desc" },
      select: { amount: true, foodId: true, meal: true, portionLabel: true },
      take: RECENT_SCAN_ROWS,
      where: { createdAt: { gte: since }, foodId: { not: null }, userId }
    });
    const latest = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      if (row.foodId && !latest.has(row.foodId) && latest.size < limit) latest.set(row.foodId, row);
    }

    const foods = await this.prisma.food.findMany({ include: FOOD_INCLUDE, where: { id: { in: [...latest.keys()] } } });
    const foodsById = new Map(foods.map((food) => [food.id, food]));
    const favorites = await this.favoriteIds(userId, foods.map((food) => food.id));

    return [...latest.entries()].flatMap(([foodId, row]) => {
      const food = foodsById.get(foodId);
      return food ? [{ food: toFoodDto(food, favorites.has(food.id)), lastAmount: row.amount, lastMeal: row.meal, lastPortionLabel: row.portionLabel }] : [];
    });
  }

  async favorites(userId: string): Promise<FoodDto[]> {
    const rows = await this.prisma.foodFavorite.findMany({ include: { food: { include: FOOD_INCLUDE } }, orderBy: { createdAt: "desc" }, where: { userId } });
    return rows.map((row) => toFoodDto(row.food, true));
  }

  /** `idOrCode` is a food id or "off:<code>" for a product that is not stored yet. */
  async addFavorite(userId: string, idOrCode: string) {
    const ref = idOrCode.startsWith(OFF_PREFIX) ? { offCode: idOrCode.slice(OFF_PREFIX.length) } : { foodId: idOrCode };
    const food = await this.resolve(userId, ref);

    await this.prisma.foodFavorite.upsert({ create: { foodId: food.id, userId }, update: {}, where: { userId_foodId: { foodId: food.id, userId } } });
    return toFoodDto(food, true);
  }

  async removeFavorite(userId: string, foodId: string) {
    await this.prisma.foodFavorite.deleteMany({ where: { foodId, userId } });
  }

  private storeOff(parsed: ParsedFood) {
    const { portions, ...values } = parsed;
    return this.prisma.food.upsert({
      create: { ...values, barcode: parsed.offCode, portions: { create: portions.map((portion, position) => ({ ...portion, position })) }, source: "OFF" },
      include: FOOD_INCLUDE,
      update: {},
      where: { offCode: parsed.offCode }
    });
  }

  private async searchLocal(userId: string, query: string) {
    const words = query.trim().toLowerCase().split(/\s+/);
    const rows = await this.prisma.food.findMany({
      include: FOOD_INCLUDE,
      orderBy: { name: "asc" },
      take: LOCAL_SEARCH_ROWS,
      where: { AND: words.map((word) => ({ name: { contains: word, mode: "insensitive" as const } })), OR: [{ source: "BASIC" }, { userId }] }
    });
    const rank = (food: FoodRow) => (food.name.toLowerCase().startsWith(words[0]) ? 0 : 1);

    return rows.sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length).slice(0, SEARCH_RESULT_MAX);
  }

  private async favoriteIds(userId: string, foodIds: string[]) {
    const rows = await this.prisma.foodFavorite.findMany({ select: { foodId: true }, where: { foodId: { in: foodIds }, userId } });
    return new Set(rows.map((row) => row.foodId));
  }
}
