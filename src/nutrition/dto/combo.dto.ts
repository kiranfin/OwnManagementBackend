import { Meal } from "@prisma/client";
import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";
import { IsDay } from "../day";
import { MAX_AMOUNT } from "./create-entry.dto";

const MAX_ITEMS = 40;
const MAX_SERVINGS = 20;

export class ComboItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  foodId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  offCode?: string;

  @IsNumber()
  @Min(0.1)
  @Max(MAX_AMOUNT)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  portionLabel?: string;
}

/** Create and update (PATCH replaces the name, servings and items). */
export class CreateComboDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  /** How many portions the combo makes. Logging one portion logs `amount / servings` of every item. */
  @IsInt()
  @Min(1)
  @Max(MAX_SERVINGS)
  servings!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => ComboItemDto)
  items!: ComboItemDto[];
}

export class LogComboDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  clientId!: string;

  @IsDay()
  day!: string;

  @IsEnum(Meal)
  meal!: Meal;

  /** How many portions were eaten, one by default. */
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(MAX_SERVINGS)
  portions?: number;
}
