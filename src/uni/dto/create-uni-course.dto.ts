import { UNI_COLOR_PATTERN, UniColor } from "../uni-color";
import { Transform } from "class-transformer";
import { IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { MAX_ABBREVIATION_LENGTH, MAX_COURSE_TITLE_LENGTH } from "./update-uni-course.dto";

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

export class CreateUniCourseDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_COURSE_TITLE_LENGTH)
  title!: string;

  /** Without one the abbreviation is made from the title. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_ABBREVIATION_LENGTH)
  abbreviation?: string;

  @IsOptional()
  @Matches(UNI_COLOR_PATTERN)
  color?: UniColor;
}
