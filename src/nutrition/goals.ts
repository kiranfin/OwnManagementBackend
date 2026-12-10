import { ActivityLevel, GoalType, NutritionSex } from "@prisma/client";
import { GoalView } from "./nutrition.types";

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = { HIGH: 1.7, LOW: 1.2, MODERATE: 1.5, VERY_HIGH: 1.9 };
/** Energy in one kilogram of body weight. */
const KCAL_PER_KG = 7700;
const DAYS_PER_WEEK = 7;
/** Used while body data is missing. */
export const DEFAULT_KCAL_GOAL = 2000;
const MIN_KCAL_GOAL = 1200;
const KCAL_STEP = 10;
const KCAL_PER_GRAM = { carbs: 4, fat: 9, protein: 4 };
/** A day counts as in goal between these shares of its budget. */
const IN_GOAL_MIN = 0.9;
const IN_GOAL_MAX = 1.05;
/** A common estimate: one step is about 41.5 % of the body height. */
const STEP_LENGTH_SHARE = 0.415;
/** Used while neither an own step length nor the height is known. */
export const DEFAULT_STEP_LENGTH_CM = 72;

/** The profile fields the goal math reads. */
export type GoalInput = {
  activity: ActivityLevel;
  birthYear: number | null;
  carbsPct: number;
  fatPct: number;
  goal: GoalType;
  heightCm: number | null;
  kcalOverride: number | null;
  proteinPct: number;
  sex: NutritionSex | null;
  stepGoal: number;
  stepLengthCm: number | null;
  waterGoalMl: number;
  weeklyRateKg: number;
};

/** Basal metabolic rate, Mifflin-St Jeor. */
export function computeBmr(kg: number, heightCm: number, age: number, sex: NutritionSex) {
  return 10 * kg + 6.25 * heightCm - 5 * age + (sex === "MALE" ? 5 : -161);
}

/** Kcal goal, macro grams and the numbers behind them. Falls back to 2000 kcal while body data is missing. */
export function computeGoals(input: GoalInput, weightKg: number | null, year: number): GoalView {
  const missing: string[] = [];
  if (input.heightCm === null) missing.push("heightCm");
  if (input.birthYear === null) missing.push("birthYear");
  if (input.sex === null) missing.push("sex");
  if (weightKg === null) missing.push("weight");

  let bmr: number | null = null;
  let tdee: number | null = null;
  if (input.heightCm !== null && input.birthYear !== null && input.sex !== null && weightKg !== null) {
    bmr = computeBmr(weightKg, input.heightCm, year - input.birthYear, input.sex);
    tdee = bmr * ACTIVITY_FACTORS[input.activity];
  }

  const kcalGoal = input.kcalOverride ?? goalFromTdee(tdee, input);
  return {
    bmr: bmr === null ? null : Math.round(bmr),
    kcalGoal,
    macroGrams: macroGrams(kcalGoal, input),
    missing,
    stepGoal: input.stepGoal,
    stepLengthCm: stepLength(input),
    tdee: tdee === null ? null : Math.round(tdee),
    waterGoalMl: input.waterGoalMl,
    weightKg
  };
}

/** The own step length, else one estimated from the height, else a default. Turns steps into km. */
export function stepLength(input: Pick<GoalInput, "heightCm" | "stepLengthCm">) {
  if (input.stepLengthCm !== null) return input.stepLengthCm;
  return input.heightCm === null ? DEFAULT_STEP_LENGTH_CM : Math.round(input.heightCm * STEP_LENGTH_SHARE);
}

function goalFromTdee(tdee: number | null, input: GoalInput) {
  if (tdee === null) return DEFAULT_KCAL_GOAL;

  const daily = (input.weeklyRateKg * KCAL_PER_KG) / DAYS_PER_WEEK;
  const raw = input.goal === "LOSE" ? tdee - daily : input.goal === "GAIN" ? tdee + daily : tdee;
  return Math.max(MIN_KCAL_GOAL, Math.round(raw / KCAL_STEP) * KCAL_STEP);
}

function macroGrams(kcal: number, input: Pick<GoalInput, "carbsPct" | "fatPct" | "proteinPct">) {
  return {
    carbs: Math.round((kcal * input.carbsPct) / 100 / KCAL_PER_GRAM.carbs),
    fat: Math.round((kcal * input.fatPct) / 100 / KCAL_PER_GRAM.fat),
    protein: Math.round((kcal * input.proteinPct) / 100 / KCAL_PER_GRAM.protein)
  };
}

/** Kcal a day may use: the goal plus the active kcal when the user wants them counted. */
export function dayBudget(kcalGoal: number, activeKcal: number, addActivityKcal: boolean) {
  return kcalGoal + (addActivityKcal ? activeKcal : 0);
}

/** A day with no entries is never in goal. */
export function isInGoal(eatenKcal: number, budget: number, hasEntries: boolean) {
  if (!hasEntries || budget <= 0) return false;

  const share = eatenKcal / budget;
  return share >= IN_GOAL_MIN && share <= IN_GOAL_MAX;
}
