import { IsString, MinLength } from "class-validator";

export class MergeUniCourseDto {
  /** The course that stays. The course in the URL is merged into it and disappears. */
  @IsString()
  @MinLength(1)
  intoId!: string;
}
