import { ActivityLevel, GoalType, NutritionSex, SleepSourceMode } from "@prisma/client";
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, Max, Min } from "class-validator";

const MAX_KCAL_OVERRIDE = 10000;

/** Partial update. The three macro shares must add up to 100 together. */
export class UpdateProfileDto {
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(250)
  heightCm?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(2100)
  birthYear?: number | null;

  @IsOptional()
  @IsEnum(NutritionSex)
  sex?: NutritionSex | null;

  @IsOptional()
  @IsEnum(ActivityLevel)
  activity?: ActivityLevel;

  @IsOptional()
  @IsEnum(GoalType)
  goal?: GoalType;

  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(1.5)
  weeklyRateKg?: number;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(400)
  targetWeightKg?: number | null;

  @IsOptional()
  @IsInt()
  @Min(800)
  @Max(MAX_KCAL_OVERRIDE)
  kcalOverride?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  proteinPct?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  carbsPct?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  fatPct?: number;

  @IsOptional()
  @IsInt()
  @Min(500)
  @Max(8000)
  waterGoalMl?: number;

  @IsOptional()
  @IsBoolean()
  hotDayBonus?: boolean;

  @IsOptional()
  @IsBoolean()
  addActivityKcal?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(50000)
  stepGoal?: number;

  @IsOptional()
  @IsInt()
  @Min(40)
  @Max(120)
  stepLengthCm?: number | null;

  @IsOptional()
  @IsBoolean()
  stepGoalNotify?: boolean;

  @IsOptional()
  @IsInt()
  @Min(240)
  @Max(720)
  sleepGoalMin?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  sleepLatencyMin?: number;

  @IsOptional()
  @IsEnum(SleepSourceMode)
  sleepSource?: SleepSourceMode;

  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(300)
  brushGoalSec?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  brushPerDay?: number;
}
