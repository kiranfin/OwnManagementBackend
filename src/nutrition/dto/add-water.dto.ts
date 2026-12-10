import { DrinkKind } from "@prisma/client";
import { IsEnum, IsInt, IsString, Max, MaxLength, Min, MinLength } from "class-validator";
import { IsDay } from "../day";

const MAX_DRINK_ML = 3000;

export class AddWaterDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  clientId!: string;

  @IsDay()
  day!: string;

  @IsInt()
  @Min(10)
  @Max(MAX_DRINK_ML)
  ml!: number;

  @IsEnum(DrinkKind)
  kind!: DrinkKind;
}
