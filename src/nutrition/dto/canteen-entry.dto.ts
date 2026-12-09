import { Meal } from "@prisma/client";
import { Type } from "class-transformer";
import { IsEnum, IsNumber, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";
import { IsDay } from "../day";
import { MAX_AMOUNT } from "./create-entry.dto";

const MAX_KCAL_PER_100 = 1000;
const MAX_GRAMS_PER_100 = 100;

export class Per100Dto {
  @IsNumber()
  @Min(0)
  @Max(MAX_KCAL_PER_100)
  kcal!: number;

  @IsNumber()
  @Min(0)
  @Max(MAX_GRAMS_PER_100)
  protein!: number;

  @IsNumber()
  @Min(0)
  @Max(MAX_GRAMS_PER_100)
  carbs!: number;

  @IsNumber()
  @Min(0)
  @Max(MAX_GRAMS_PER_100)
  fat!: number;
}

/** A canteen dish eaten today. The values come from the menu, there is no stored food. */
export class CanteenEntryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  clientId!: string;

  @IsDay()
  day!: string;

  @IsEnum(Meal)
  meal!: Meal;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @IsNumber()
  @Min(1)
  @Max(MAX_AMOUNT)
  amount!: number;

  @ValidateNested()
  @Type(() => Per100Dto)
  per100!: Per100Dto;
}
