import { BrushingSource } from "@prisma/client";
import { IsEnum, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min, MinLength } from "class-validator";
import { IsDay } from "../day";

const MAX_BRUSHING_SEC = 60 * 60;
/** The brush sends a pressure as one byte in steps of 100 mN. */
const MAX_PRESSURE_MN = 25_500;
const MAX_MODE_CODE = 255;

/** Body of `POST /nutrition/brushing`: one brushing from the brush or typed in. */
export class BrushingDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  clientId!: string;

  @IsDay()
  day!: string;

  @IsISO8601()
  startedAt!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_BRUSHING_SEC)
  durationSec!: number;

  @IsEnum(BrushingSource)
  source!: BrushingSource;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_BRUSHING_SEC)
  highPressureSec?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_BRUSHING_SEC)
  lowPressureSec?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_PRESSURE_MN)
  avgPressureMn?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_PRESSURE_MN)
  maxPressureMn?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_MODE_CODE)
  mode?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  batteryEnd?: number;
}
