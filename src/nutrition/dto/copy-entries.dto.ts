import { Meal } from "@prisma/client";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsString } from "class-validator";
import { IsDay } from "../day";

const MAX_COPY = 100;

export class CopyEntriesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_COPY)
  @IsString({ each: true })
  entryIds!: string[];

  @IsDay()
  toDay!: string;

  @IsEnum(Meal)
  toMeal!: Meal;
}
