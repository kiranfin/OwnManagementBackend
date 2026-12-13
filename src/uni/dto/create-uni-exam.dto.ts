import { Transform } from "class-transformer";
import { IsISO8601, IsOptional, IsString, MaxLength } from "class-validator";
import { MAX_LOCATION_LENGTH } from "./update-uni-event.dto";

export class CreateUniExamDto {
  @IsISO8601()
  startAt!: string;

  @IsISO8601()
  endAt!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() || null : value))
  @IsString()
  @MaxLength(MAX_LOCATION_LENGTH)
  location?: string | null;
}
