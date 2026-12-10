import { computeBmr, computeGoals, dayBudget, DEFAULT_STEP_LENGTH_CM, GoalInput, isInGoal, stepLength } from "./goals";

const base: GoalInput = {
  activity: "MODERATE",
  birthYear: 1990,
  carbsPct: 45,
  fatPct: 30,
  goal: "KEEP",
  heightCm: 180,
  kcalOverride: null,
  proteinPct: 25,
  sex: "MALE",
  stepGoal: 10000,
  stepLengthCm: null,
  waterGoalMl: 2500,
  weeklyRateKg: 0.5
};

describe("stepLength", () => {
  it("prefers the own step length", () => {
    expect(stepLength({ heightCm: 180, stepLengthCm: 80 })).toBe(80);
  });

  it("estimates it from the height", () => {
    expect(stepLength({ heightCm: 180, stepLengthCm: null })).toBe(75);
  });

  it("falls back to a default without the height", () => {
    expect(stepLength({ heightCm: null, stepLengthCm: null })).toBe(DEFAULT_STEP_LENGTH_CM);
  });
});

describe("goals", () => {
  it("computes the BMR with Mifflin-St Jeor", () => {
    expect(computeBmr(80, 180, 36, "MALE")).toBe(10 * 80 + 6.25 * 180 - 5 * 36 + 5);
    expect(computeBmr(60, 165, 30, "FEMALE")).toBe(10 * 60 + 6.25 * 165 - 5 * 30 - 161);
  });

  it("multiplies the BMR by the activity factor for KEEP", () => {
    const view = computeGoals(base, 80, 2026);

    expect(view.bmr).toBe(1750);
    expect(view.tdee).toBe(Math.round(1750 * 1.5));
    expect(view.kcalGoal).toBe(2630);
    expect(view.missing).toEqual([]);
  });

  it("subtracts the weekly rate for LOSE and adds it for GAIN", () => {
    const daily = (0.5 * 7700) / 7;
    expect(computeGoals({ ...base, goal: "LOSE" }, 80, 2026).kcalGoal).toBe(Math.round((1750 * 1.5 - daily) / 10) * 10);
    expect(computeGoals({ ...base, goal: "GAIN" }, 80, 2026).kcalGoal).toBe(Math.round((1750 * 1.5 + daily) / 10) * 10);
  });

  it("never goes below 1200 kcal", () => {
    const small: GoalInput = { ...base, activity: "LOW", goal: "LOSE", heightCm: 150, sex: "FEMALE", weeklyRateKg: 1 };

    expect(computeGoals(small, 45, 2026).kcalGoal).toBe(1200);
  });

  it("lets the override win", () => {
    expect(computeGoals({ ...base, kcalOverride: 1800 }, 80, 2026).kcalGoal).toBe(1800);
  });

  it("falls back to 2000 kcal and lists what is missing", () => {
    const view = computeGoals({ ...base, birthYear: null, sex: null }, null, 2026);

    expect(view.kcalGoal).toBe(2000);
    expect(view.bmr).toBeNull();
    expect(view.missing).toEqual(["birthYear", "sex", "weight"]);
  });

  it("turns the macro shares into grams", () => {
    const view = computeGoals({ ...base, kcalOverride: 2000 }, 80, 2026);

    expect(view.macroGrams).toEqual({ carbs: 225, fat: 67, protein: 125 });
  });

  it("adds active kcal to the budget only when asked", () => {
    expect(dayBudget(2100, 320, true)).toBe(2420);
    expect(dayBudget(2100, 320, false)).toBe(2100);
  });

  it("counts a day as in goal between 90 and 105 percent, never without entries", () => {
    expect(isInGoal(1890, 2100, true)).toBe(true);
    expect(isInGoal(2205, 2100, true)).toBe(true);
    expect(isInGoal(1880, 2100, true)).toBe(false);
    expect(isInGoal(2210, 2100, true)).toBe(false);
    expect(isInGoal(0, 2100, false)).toBe(false);
  });
});
