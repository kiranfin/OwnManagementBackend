import { Type } from "class-transformer";
import { IsOptional, IsString, MaxLength, MinLength, ValidateNested } from "class-validator";
import { HostInfoDto } from "./agent.dto";

export class CreateConnectDto {
  /** Set for "Neu verbinden": the code then replaces the agent of exactly this server. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  serverId?: string;
}

/** What the machine tells about itself, used to guess provider and address. All of it is optional. */
export class EnrollHintsDto {
  @IsOptional() @IsString() @MaxLength(120) vendor?: string | null;
  @IsOptional() @IsString() @MaxLength(120) model?: string | null;
  @IsOptional() @IsString() @MaxLength(120) address?: string | null;
}

export class EnrollDto {
  @IsString() @MinLength(1) @MaxLength(32) code!: string;

  /** Content of `/etc/machine-id`. Only its hash is stored. */
  @IsString() @MinLength(8) @MaxLength(128) machineId!: string;

  @ValidateNested()
  @Type(() => HostInfoDto)
  info!: HostInfoDto;

  @ValidateNested()
  @Type(() => EnrollHintsDto)
  hints!: EnrollHintsDto;
}
