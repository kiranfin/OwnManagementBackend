import { UniColor } from "@prisma/client";
import { Transform } from "class-transformer";
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export const MAX_ABBREVIATION_LENGTH = 4;

export class UpdateUniCourseDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_ABBREVIATION_LENGTH)
  abbreviation?: string;

  @IsOptional()
  @IsEnum(UniColor)
  color?: UniColor;

  @IsOptional()
  @IsBoolean()
  noDeadlines?: boolean;

  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}
