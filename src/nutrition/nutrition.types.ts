import { DrinkKind, EntrySource, FoodSource, FoodUnit, Meal } from "@prisma/client";

/** A food as the app sees it. `id` is null for an Open Food Facts product that was not stored yet. */
export type FoodDto = {
  barcode: string | null;
  brand: string | null;
  carbs: number;
  fat: number;
  favorite: boolean;
  fiber: number | null;
  id: string | null;
  kcal: number;
  name: string;
  offCode: string | null;
  portions: { amount: number; label: string }[];
  protein: number;
  salt: number | null;
  source: FoodSource;
  sugar: number | null;
  unit: FoodUnit;
};

/** Nutrition values per 100 g or ml. */
export type Per100 = { carbs: number; fat: number; kcal: number; protein: number };

export type EntryDto = {
  amount: number;
  brand: string | null;
  carbs: number;
  clientId: string;
  comboId: string | null;
  day: string;
  fat: number;
  foodId: string | null;
  id: string;
  kcal: number;
  meal: Meal;
  name: string;
  portionLabel: string | null;
  protein: number;
  source: EntrySource;
  unit: FoodUnit;
};

export type WaterEntryDto = { createdAt: string; day: string; id: string; kind: DrinkKind; ml: number };

export type MacroTotals = { carbs: number; fat: number; kcal: number; protein: number };

export type GoalView = {
  bmr: number | null;
  kcalGoal: number;
  macroGrams: { carbs: number; fat: number; protein: number };
  /** Body data that is still missing for a computed goal. */
  missing: string[];
  stepGoal: number;
  /** Centimeters per step, own value or estimated from the height. */
  stepLengthCm: number;
  tdee: number | null;
  waterGoalMl: number;
  weightKg: number | null;
};

export const MEALS: Meal[] = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];

export type RecentFoodDto = { food: FoodDto; lastAmount: number; lastMeal: Meal; lastPortionLabel: string | null };

export type FoodSearchResult = { hasMore: boolean; items: FoodDto[]; offError: string | null };
