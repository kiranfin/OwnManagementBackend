import { Type } from "class-transformer";
import { IsInt, IsNumber, IsOptional, Max, Min } from "class-validator";
import { IsDay } from "../day";

export class WeightDto {
  @IsNumber()
  @Min(20)
  @Max(400)
  kg!: number;
}

export class ActivityDto {
  @IsInt()
  @Min(0)
  @Max(200000)
  steps!: number;

  @IsInt()
  @Min(0)
  @Max(20000)
  activeKcal!: number;
}

/** An optional inclusive range of calendar days. */
export class RangeQueryDto {
  @IsOptional()
  @IsDay()
  from?: string;

  @IsOptional()
  @IsDay()
  to?: string;
}

/** A required inclusive range of calendar days. */
export class ActivityRangeQueryDto {
  @IsDay()
  from!: string;

  @IsDay()
  to!: string;
}

export class WeightListQueryDto extends RangeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2000)
  limit?: number;
}
