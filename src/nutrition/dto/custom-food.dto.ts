import { FoodUnit } from "@prisma/client";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsEnum, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";

const MAX_PER_100 = 1000;
const MAX_PORTIONS = 12;

export class PortionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label!: string;

  @IsNumber()
  @Min(0.1)
  @Max(20000)
  amount!: number;
}

/** An own food, for create and update (PATCH replaces all fields). All values are per 100 g or ml. */
export class CreateFoodDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  brand?: string;

  @IsOptional()
  @Matches(/^\d{6,14}$/, { message: "Ungültiger Barcode" })
  barcode?: string;

  @IsEnum(FoodUnit)
  unit!: FoodUnit;

  @IsNumber()
  @Min(0)
  @Max(MAX_PER_100)
  kcal!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  protein!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  carbs!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  fat!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  sugar?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  fiber?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  salt?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PORTIONS)
  @ValidateNested({ each: true })
  @Type(() => PortionDto)
  portions?: PortionDto[];
}
