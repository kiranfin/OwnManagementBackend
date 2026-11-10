import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min } from "class-validator";

const EXPECT = ["2xx", "200", "json"] as const;
const URL_OPTIONS = { protocols: ["http", "https"], require_protocol: true, require_tld: false };

export class MetricsQueryDto {
  @IsIn(["cpu", "network", "disk"])
  type!: "cpu" | "network" | "disk";

  @IsIn(["1h", "24h", "7d"])
  range!: "1h" | "24h" | "7d";
}

export class TestServiceDto {
  @IsUrl(URL_OPTIONS)
  @MaxLength(500)
  healthUrl!: string;

  @IsOptional()
  @IsIn(EXPECT)
  expect?: (typeof EXPECT)[number];

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(30000)
  timeoutMs?: number;
}

export class CreateServiceDto extends TestServiceDto {
  @IsString()
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsIn(["manual", "discovered"])
  source?: "manual" | "discovered";
}

export class UpdateServiceDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsUrl(URL_OPTIONS)
  @MaxLength(500)
  healthUrl?: string;

  @IsOptional()
  @IsIn(EXPECT)
  expect?: (typeof EXPECT)[number];

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(30000)
  timeoutMs?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

export class DismissDiscoveryDto {
  @IsString()
  @MaxLength(120)
  key!: string;
}
