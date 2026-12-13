import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { MAX_LEAD_DAYS } from "../birthday-include";

export class CreateBirthdayDto {
  @IsString()
  @MaxLength(80)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(31)
  day!: number;

  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(new Date().getFullYear())
  year?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  /** Days before the birthday for the early reminder, 0 = none, missing = the app's default. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_LEAD_DAYS)
  leadDays?: number;
}
