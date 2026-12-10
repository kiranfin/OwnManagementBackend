import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { FoodUnit } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import basicFoodsJson from "./basic-foods.json";

/** One entry of `basic-foods.json`. Values per 100 g or ml, from USDA FoodData Central (public domain). */
export type BasicFood = {
  basicKey: string;
  carbs: number;
  fat: number;
  fiber: number | null;
  kcal: number;
  name: string;
  portions: { amount: number; label: string }[];
  protein: number;
  sugar: number | null;
  unit: FoodUnit;
};

export const BASIC_FOODS = basicFoodsJson as BasicFood[];

/** Keeps the basic foods in the database in step with the JSON file, keyed by `basicKey`. */
@Injectable()
export class BasicFoodsSeed implements OnModuleInit {
  private readonly logger = new Logger(BasicFoodsSeed.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.prisma.$transaction(
      BASIC_FOODS.map(({ basicKey, portions, ...values }) => {
        const portionRows = portions.map((portion, position) => ({ ...portion, position }));

        return this.prisma.food.upsert({
          create: { ...values, basicKey, portions: { create: portionRows }, source: "BASIC" },
          update: { ...values, portions: { create: portionRows, deleteMany: {} } },
          where: { basicKey }
        });
      })
    );
    this.logger.log(`Basic foods ready (${BASIC_FOODS.length})`);
  }
}
