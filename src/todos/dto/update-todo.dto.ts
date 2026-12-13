import { Area, PriorityLane, RecurrenceType, TodoStatus } from "@prisma/client";
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { MAX_RECURRENCE_INTERVAL } from "../todo-recurrence";

export class UpdateTodoDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsEnum(TodoStatus)
  status?: TodoStatus;

  @IsOptional()
  @IsEnum(PriorityLane)
  priorityLane?: PriorityLane;

  @IsOptional()
  @IsEnum(Area)
  area?: Area;

  @IsOptional()
  @IsDateString()
  startAt?: string | null;

  @IsOptional()
  @IsDateString()
  endAt?: string | null;

  @IsOptional()
  @IsDateString()
  reminderAt?: string | null;

  /** false = no notification for this todo. */
  @IsOptional()
  @IsBoolean()
  reminderEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  calendarEnabled?: boolean;

  @IsOptional()
  @IsString()
  categoryId?: string | null;

  /** Repeat rule, null stops repeating. A repeating todo needs `startAt`. */
  @IsOptional()
  @IsEnum(RecurrenceType)
  recurrenceType?: RecurrenceType | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_RECURRENCE_INTERVAL)
  recurrenceInterval?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  recurrenceWeekdays?: number[];

  @IsOptional()
  @IsDateString()
  recurrenceUntil?: string | null;
}
