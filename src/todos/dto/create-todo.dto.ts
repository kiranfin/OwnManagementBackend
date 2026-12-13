import { Area, PriorityLane, RecurrenceType } from "@prisma/client";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min
} from "class-validator";
import { MAX_RECURRENCE_INTERVAL } from "../todo-recurrence";
import { MAX_SUBTASK_TITLE_LENGTH, MAX_SUBTASKS_PER_TODO } from "../todo-include";

export class CreateTodoDto {
  @IsString()
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsEnum(PriorityLane)
  priorityLane?: PriorityLane;

  @IsOptional()
  @IsEnum(Area)
  area?: Area;

  @IsOptional()
  @IsDateString()
  startAt?: string;

  @IsOptional()
  @IsDateString()
  endAt?: string;

  @IsOptional()
  @IsDateString()
  reminderAt?: string;

  /** false = no notification for this todo. */
  @IsOptional()
  @IsBoolean()
  reminderEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  calendarEnabled?: boolean;

  @IsOptional()
  @IsString()
  categoryId?: string;

  /** Key of the device calendar event this todo is taken over from. A second takeover returns the existing todo. */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  externalKey?: string;

  /** Uni course of a submission the user adds by hand ("Abgabe anlegen"). Must belong to the user. */
  @IsOptional()
  @IsString()
  uniCourseId?: string;

  /** Repeat rule. A repeating todo needs `startAt`. */
  @IsOptional()
  @IsEnum(RecurrenceType)
  recurrenceType?: RecurrenceType;

  /** Days between occurrences, required for CUSTOM_INTERVAL. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_RECURRENCE_INTERVAL)
  recurrenceInterval?: number;

  /** Weekdays of a WEEKLY rule, 1 = Monday to 7 = Sunday. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  recurrenceWeekdays?: number[];

  /** No occurrence after this instant. */
  @IsOptional()
  @IsDateString()
  recurrenceUntil?: string;

  /** Titles of the subtasks, in order. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SUBTASKS_PER_TODO)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(MAX_SUBTASK_TITLE_LENGTH, { each: true })
  subtasks?: string[];
}
