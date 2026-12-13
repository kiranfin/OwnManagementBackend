import { Transform } from "class-transformer";
import { IsBoolean, IsIn, IsISO8601, IsOptional, IsString, MaxLength } from "class-validator";

export const MAX_LOCATION_LENGTH = 120;

export class UpdateUniEventDto {
  /** Promotes an ILIAS date (an exam candidate) to an exam. */
  @IsOptional()
  @IsIn(["EXAM"])
  kind?: "EXAM";

  @IsOptional()
  @IsBoolean()
  dismissed?: boolean;

  /** Start of an exam, edited by hand. */
  @IsOptional()
  @IsISO8601()
  startAt?: string;

  @IsOptional()
  @IsISO8601()
  endAt?: string;

  /** Place of an exam. An empty text or null clears it. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() || null : value))
  @IsString()
  @MaxLength(MAX_LOCATION_LENGTH)
  location?: string | null;
}
