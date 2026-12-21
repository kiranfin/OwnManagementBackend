import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { userColorPattern } from "../../common/user-color";
import { MetricRange, SERVER_COLORS, ServerColor } from "../server.types";

export class UpdateServerDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(3)
  short?: string;

  @IsOptional()
  @Matches(userColorPattern(SERVER_COLORS))
  color?: ServerColor;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  provider?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  location?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  address?: string | null;
}

export class ReorderServersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  ids!: string[];
}

export class MetricsQueryDto {
  @IsIn(["1h", "24h", "7d"])
  range!: MetricRange;
}
