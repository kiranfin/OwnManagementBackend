import { StudyMode } from "@prisma/client";
import { IsEnum, IsOptional, IsString, MaxLength } from "class-validator";

export class UpdateStudySubjectDto {
  /** A course of the user, or null for "belongs to no course". Left out, the link stays. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  courseId?: string | null;

  @IsOptional()
  @IsEnum(StudyMode)
  mode?: StudyMode;
}
