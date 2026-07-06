import { IsDateString, IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export class CreateWatchSeasonDto {
  @IsInt()
  @Min(1)
  seasonNumber!: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsDateString()
  releaseDate?: string;
}
