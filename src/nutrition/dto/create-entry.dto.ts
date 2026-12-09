import { Meal } from "@prisma/client";
import { IsEnum, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from "class-validator";
import { IsDay } from "../day";

export const MAX_AMOUNT = 20000;

/** Logs one food. Give `foodId` for a stored food or `offCode` for an Open Food Facts product. */
export class CreateEntryDto {
  /** Set by the app, so a replayed outbox operation never duplicates the entry. */
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  clientId!: string;

  @IsDay()
  day!: string;

  @IsEnum(Meal)
  meal!: Meal;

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
