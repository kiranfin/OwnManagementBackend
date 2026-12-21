import { SleepConfidence, SleepSource } from "@prisma/client";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsInt, IsISO8601, IsIn, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";

const MAX_AWAKENINGS = 40;
const MAX_STAGES = 500;
const MAX_PRE_SLEEP_APPS = 3;
const MAX_NIGHT_MIN = 24 * 60;
const MAX_LABEL_LENGTH = 80;

export const SLEEP_STAGES = ["awake", "light", "deep", "rem"] as const;

/** A short phase awake inside the night. */
export class AwakeningDto {
  @IsISO8601()
  at!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_NIGHT_MIN)
  min!: number;
}

/** One block of a watch night. */
export class SleepStageDto {
  @IsIn(SLEEP_STAGES)
  stage!: (typeof SLEEP_STAGES)[number];

  @IsISO8601()
  startAt!: string;

  @IsISO8601()
  endAt!: string;
}

/** An app used in the last hour before the night. */
export class PreSleepAppDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_LABEL_LENGTH)
  label!: string;

  @IsInt()
  @Min(0)
  @Max(60)
  min!: number;
}

/** Body of `PUT /nutrition/sleep/:day`: the summary of one night. */
export class SleepNightDto {
  @IsISO8601()
  bedAt!: string;

  @IsISO8601()
  wakeAt!: string;

  @IsInt()
  @Min(0)
  @Max(MAX_NIGHT_MIN)
  asleepMin!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_NIGHT_MIN)
  awakeMin!: number;

  @IsArray()
  @ArrayMaxSize(MAX_AWAKENINGS)
  @ValidateNested({ each: true })
  @Type(() => AwakeningDto)
  awakenings!: AwakeningDto[];

  @IsEnum(SleepSource)
  source!: SleepSource;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_STAGES)
  @ValidateNested({ each: true })
  @Type(() => SleepStageDto)
  stages?: SleepStageDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  preSleepMin?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PRE_SLEEP_APPS)
  @ValidateNested({ each: true })
  @Type(() => PreSleepAppDto)
  preSleepApps?: PreSleepAppDto[];

  @IsOptional()
  @IsString()
  @MaxLength(MAX_LABEL_LENGTH)
  firstApp?: string;

  /** The estimate of the phone for the same night, sent along with a watch night or a correction. */
  @IsOptional()
  @IsISO8601()
  phoneBedAt?: string;

  @IsOptional()
  @IsISO8601()
  phoneWakeAt?: string;

  @IsEnum(SleepConfidence)
  confidence!: SleepConfidence;

  @IsOptional()
  @IsBoolean()
  ignored?: boolean;

  /** True when the user set the times, so no estimate may replace the night later. */
  @IsOptional()
  @IsBoolean()
  corrected?: boolean;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  clientId!: string;
}
