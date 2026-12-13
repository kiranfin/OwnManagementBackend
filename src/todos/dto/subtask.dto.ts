import { ArrayMaxSize, IsArray, IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";
import { MAX_SUBTASK_TITLE_LENGTH, MAX_SUBTASKS_PER_TODO } from "../todo-include";

export class CreateSubtaskDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SUBTASK_TITLE_LENGTH)
  title!: string;
}

export class UpdateSubtaskDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SUBTASK_TITLE_LENGTH)
  title?: string;

  @IsOptional()
  @IsBoolean()
  done?: boolean;
}

export class ReorderSubtasksDto {
  /** Every subtask id of the todo, in the new order. */
  @IsArray()
  @ArrayMaxSize(MAX_SUBTASKS_PER_TODO)
  @IsString({ each: true })
  ids!: string[];
}

export class DeleteTodoQueryDto {
  /** `true` ends the whole series instead of removing one occurrence. */
  @IsOptional()
  @IsString()
  series?: string;
}
