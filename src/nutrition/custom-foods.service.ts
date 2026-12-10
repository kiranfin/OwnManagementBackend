import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { CreateFoodDto } from "./dto/custom-food.dto";
import { FOOD_INCLUDE, toFoodDto } from "./food.mapper";

/** The user's own foods. */
@Injectable()
export class CustomFoodsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const foods = await this.prisma.food.findMany({ include: FOOD_INCLUDE, orderBy: { name: "asc" }, where: { source: "CUSTOM", userId } });
    const favorites = await this.prisma.foodFavorite.findMany({ select: { foodId: true }, where: { foodId: { in: foods.map((food) => food.id) }, userId } });
    const favoriteIds = new Set(favorites.map((favorite) => favorite.foodId));

    return foods.map((food) => toFoodDto(food, favoriteIds.has(food.id)));
  }

  async create(userId: string, dto: CreateFoodDto) {
    const { portions, ...values } = dto;
    const food = await this.prisma.food.create({
      data: { ...values, portions: { create: this.portionRows(portions) }, source: "CUSTOM", userId },
      include: FOOD_INCLUDE
    });

    return toFoodDto(food, false);
  }

  /** Replaces all fields. Entries in the diary keep their snapshot, so history does not change. */
  async update(userId: string, id: string, dto: CreateFoodDto) {
    await this.findOwn(userId, id);
    const { portions, ...values } = dto;
    const food = await this.prisma.food.update({
      data: { ...values, portions: { create: this.portionRows(portions), deleteMany: {} } },
      include: FOOD_INCLUDE,
      where: { id }
    });
    const favorite = await this.prisma.foodFavorite.count({ where: { foodId: id, userId } });

    return toFoodDto(food, favorite > 0);
  }

  async remove(userId: string, id: string) {
    await this.findOwn(userId, id);

    const inCombo = await this.prisma.comboItem.count({ where: { foodId: id } });
    if (inCombo > 0) throw new ConflictException("Das Lebensmittel wird in einer Kombi verwendet");

    await this.prisma.food.delete({ where: { id } });
  }

  private async findOwn(userId: string, id: string) {
    const food = await this.prisma.food.findFirst({ select: { id: true }, where: { id, source: "CUSTOM", userId } });
    if (!food) throw new NotFoundException("Lebensmittel nicht gefunden");
  }

  private portionRows(portions: CreateFoodDto["portions"]) {
    return (portions ?? []).map(({ amount, label }, position) => ({ amount, label, position }));
  }
}
