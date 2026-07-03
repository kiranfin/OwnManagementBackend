import { IsOptional, IsString, MaxLength } from "class-validator";

export class NoteFiltersDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(48)
  tag?: string;
}
