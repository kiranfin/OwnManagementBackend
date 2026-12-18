import { Type } from "class-transformer";
import { IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateIf, ValidateNested } from "class-validator";
import { HostInfoDto } from "./agent.dto";

export class CreateConnectDto {
  /** Set for "Erneut verbinden": the code then replaces the agent of exactly this server, name and address are its own. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  serverId?: string;

  /** What the user calls the new server. Not needed (and ignored) with `serverId`. */
  @ValidateIf((dto: CreateConnectDto) => !dto.serverId)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  /** IP or domain of the new server, checked again by the backend. Not needed (and ignored) with `serverId`. */
  @ValidateIf((dto: CreateConnectDto) => !dto.serverId)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  address?: string;
}

export class CheckAddressDto {
  @IsString()
  @MaxLength(255)
  address!: string;
}

/** The install script reports why it stopped. Only `failed` exists, the other stages the backend sees itself. */
export class ConnectProgressDto {
  @IsString() @MinLength(1) @MaxLength(32) code!: string;
  @IsIn(["failed"]) stage!: "failed";
  /** A key of `FAIL_REASONS`, unknown keys are shown with a generic text. */
  @IsString() @MinLength(1) @MaxLength(200) reason!: string;
}

/** What the machine tells about itself, used to guess the provider. All of it is optional. */
export class EnrollHintsDto {
  @IsOptional() @IsString() @MaxLength(120) vendor?: string | null;
  @IsOptional() @IsString() @MaxLength(120) model?: string | null;
}

export class EnrollDto {
  @IsString() @MinLength(1) @MaxLength(32) code!: string;

  /** Content of `/etc/machine-id`. Only its hash is stored. */
  @IsString() @MinLength(8) @MaxLength(128) machineId!: string;

  /**
   * The token the agent on this machine already has (`OM_TOKEN` of its `agent.env`). Only a script running as root on
   * the machine can send it, so it is the proof that this account may share the machine's agent with the other accounts.
   */
  @IsOptional() @IsString() @MinLength(1) @MaxLength(256) existingToken?: string;

  @ValidateNested()
  @Type(() => HostInfoDto)
  info!: HostInfoDto;

  @ValidateNested()
  @Type(() => EnrollHintsDto)
  hints!: EnrollHintsDto;
}
