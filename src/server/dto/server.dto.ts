import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";
import { CheckOptionsDto } from "../check-options";
import { CHECK_KINDS, CheckKind } from "../server.types";

const EXPECT = ["2xx", "200", "json"] as const;
/** The target is checked against its kind in `validateTarget`, the DTO only bounds it. */
const MAX_TARGET_LENGTH = 500;

export class TestServiceDto {
  /** The server whose agent runs the check, so localhost addresses mean that machine. */
  @IsString()
  @MaxLength(60)
  serverId!: string;

  @IsIn(CHECK_KINDS)
  kind!: CheckKind;

  /** A URL, `host:port`, a systemd unit or a container name, depending on `kind`. */
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TARGET_LENGTH)
  target!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CheckOptionsDto)
  options?: CheckOptionsDto;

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

export class BulkServiceItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsIn(CHECK_KINDS)
  kind!: CheckKind;

  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TARGET_LENGTH)
  target!: string;
}

/** The backends picked after connecting a server ("n Backends hinzufügen"). */
export class BulkServicesDto {
  @IsString()
  @MaxLength(60)
  serverId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => BulkServiceItemDto)
  items!: BulkServiceItemDto[];
}

/** The kind of a backend never changes, to switch it the app deletes the backend and adds a new one. */
export class UpdateServiceDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  serverId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_TARGET_LENGTH)
  target?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CheckOptionsDto)
  options?: CheckOptionsDto;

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
