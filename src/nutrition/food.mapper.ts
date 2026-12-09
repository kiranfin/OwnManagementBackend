import { Prisma } from "@prisma/client";
import { FoodDto, MacroTotals, Per100 } from "./nutrition.types";
import { ParsedFood } from "./off.parser";

/** Query option that loads a food with its portions in display order. */
export const FOOD_INCLUDE = { portions: { orderBy: { position: "asc" } } } satisfies Prisma.FoodInclude;

export type FoodRow = Prisma.FoodGetPayload<{ include: typeof FOOD_INCLUDE }>;

export function toFoodDto(food: FoodRow, favorite: boolean): FoodDto {
  return {
    barcode: food.barcode,
    brand: food.brand,
    carbs: food.carbs,
    fat: food.fat,
    favorite,
    fiber: food.fiber,
    id: food.id,
    kcal: food.kcal,
    name: food.name,
    offCode: food.offCode,
    portions: food.portions.map(({ amount, label }) => ({ amount, label })),
    protein: food.protein,
    salt: food.salt,
    source: food.source,
    sugar: food.sugar,
    unit: food.unit
  };
}

/** An Open Food Facts search hit. It carries the stored id when someone already logged the product. */
export function parsedToDto(parsed: ParsedFood, stored: FoodRow | undefined, favorite: boolean): FoodDto {
  if (stored) return toFoodDto(stored, favorite);

  return { ...parsed, barcode: parsed.offCode, favorite, id: null, source: "OFF" };
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}

/** The totals for an amount of a food whose values are per 100 g or ml. */
export function scaleValues(per100: Per100, amount: number): MacroTotals {
  const factor = amount / 100;
  return {
    carbs: round(per100.carbs * factor),
    fat: round(per100.fat * factor),
    kcal: round(per100.kcal * factor),
    protein: round(per100.protein * factor)
  };
}
