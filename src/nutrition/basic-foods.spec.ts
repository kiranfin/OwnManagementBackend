import { BASIC_FOODS } from "./basic-foods.seed";

const KCAL_PER_GRAM_FIBER = 2;

/** Energy the macros explain. Fibre counts less than other carbohydrates. */
function macroKcal(food: (typeof BASIC_FOODS)[number]) {
  const fiber = food.fiber ?? 0;
  return 4 * food.protein + 4 * (food.carbs - fiber) + KCAL_PER_GRAM_FIBER * fiber + 9 * food.fat;
}

describe("basic foods", () => {
  it("has a unique key and name for every food", () => {
    expect(new Set(BASIC_FOODS.map((food) => food.basicKey)).size).toBe(BASIC_FOODS.length);
    expect(new Set(BASIC_FOODS.map((food) => food.name)).size).toBe(BASIC_FOODS.length);
    expect(BASIC_FOODS.length).toBeGreaterThanOrEqual(150);
  });

  it("has kcal, protein, carbs and fat for every food", () => {
    for (const food of BASIC_FOODS) {
      for (const value of [food.kcal, food.protein, food.carbs, food.fat]) {
        expect(typeof value).toBe("number");
        expect(value).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("has macros that roughly match the kcal (15 %, at least 8 kcal for very light foods)", () => {
    const off = BASIC_FOODS.filter((food) => Math.abs(macroKcal(food) - food.kcal) > Math.max(0.15 * food.kcal, 8));

    expect(off.map((food) => `${food.name}: ${food.kcal} vs ${Math.round(macroKcal(food))}`)).toEqual([]);
  });

  it("has positive portion amounts", () => {
    for (const portion of BASIC_FOODS.flatMap((food) => food.portions)) {
      expect(portion.amount).toBeGreaterThan(0);
      expect(portion.label.length).toBeGreaterThan(0);
    }
  });
});
