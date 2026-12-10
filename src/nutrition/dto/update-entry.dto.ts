import { Meal } from "@prisma/client";
import { IsEnum, IsNumber, IsOptional, Max, Min } from "class-validator";
import { IsDay } from "../day";
import { MAX_AMOUNT } from "./create-entry.dto";

export class UpdateEntryDto {
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(MAX_AMOUNT)
  amount?: number;

  @IsOptional()
  @IsEnum(Meal)
  meal?: Meal;

  @IsOptional()
  @IsDay()
  day?: string;
}
