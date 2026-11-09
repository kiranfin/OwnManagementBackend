import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";

export class UpdateTransitConnectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  icon?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  originId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  originName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  destinationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  destinationName?: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
