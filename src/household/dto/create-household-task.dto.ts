import { RecurrenceType } from "@prisma/client";
import { IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export class CreateHouseholdTaskDto {
  @IsString()
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  icon?: string;

  @IsEnum(RecurrenceType)
  recurrenceType!: RecurrenceType;

  @IsOptional()
  @IsInt()
  @Min(1)
  interval?: number;

  @IsOptional()
  @IsDateString()
  nextDueAt?: string;

  @IsOptional()
  @IsBoolean()
  reminderEnabled?: boolean;

  @IsOptional()
  @IsDateString()
  reminderAt?: string;

  /** Share with the household. Defaults to true while the user is in a household. */
  @IsOptional()
  @IsBoolean()
  shared?: boolean;

  /** Member who is responsible, null or missing = both. Shared routines only. */
  @IsOptional()
  @IsString()
  assigneeId?: string;

  /** Hand the routine to the other member after each completion. Needs a household of two. */
  @IsOptional()
  @IsBoolean()
  rotate?: boolean;
}
