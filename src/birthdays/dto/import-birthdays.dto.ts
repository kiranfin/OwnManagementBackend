import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { MAX_BIRTHDAY_IMPORT } from "../birthday-include";

/** One person of the import, for example a contact with a birthday. */
export class ImportBirthdayEntryDto {
  @IsString()
  @MaxLength(80)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(31)
  day!: number;

  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(new Date().getFullYear())
  year?: number;
}

export class ImportBirthdaysDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BIRTHDAY_IMPORT)
  @ValidateNested({ each: true })
  @Type(() => ImportBirthdayEntryDto)
  entries!: ImportBirthdayEntryDto[];
}
