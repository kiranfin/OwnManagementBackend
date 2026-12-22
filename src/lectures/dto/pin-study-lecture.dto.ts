import { IsBoolean, IsOptional, IsString, MaxLength, ValidateIf } from "class-validator";

export class PinStudyLectureDto {
  /** `uid` of a lecture date of the course, null removes the pin. */
  @ValidateIf((dto: PinStudyLectureDto) => dto.uid !== null)
  @IsString()
  @MaxLength(500)
  uid!: string | null;

  @IsOptional()
  @IsBoolean()
  carries?: boolean;
}
