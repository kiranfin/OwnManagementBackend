import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from "class-validator";
import { AGENT_REASONS, AgentReason, CHECK_KINDS, CheckKind } from "../server.types";

const NAME_SOURCES = ["docker", "package", "env", "systemd", "health", "path", "port"] as const;
const MAX_CHECKS_PER_REPORT = 100;
const MAX_RESULTS_PER_REPORT = 20;
/** Byte counts stay far below this, it only keeps nonsense out. */
const MAX_BYTES = 2 ** 60;
const MAX_PLAYERS = 1_000_000;
const MAX_SAMPLE_NAMES = 12;
const MAX_PLAYER_NAME = 32;

export class HostInfoDto {
  @IsOptional() @IsString() @MaxLength(120) hostname?: string | null;
  @IsOptional() @IsString() @MaxLength(120) os?: string | null;
  @IsOptional() @IsString() @MaxLength(120) kernel?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000) cpuCount?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_BYTES) memTotal?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_BYTES) diskTotal?: number | null;
  @IsOptional() @IsDateString() bootedAt?: string | null;
}

export class MemoryStatsDto {
  @IsNumber() @Min(0) @Max(MAX_BYTES) totalBytes!: number;
  @IsNumber() @Min(0) @Max(MAX_BYTES) availableBytes!: number;
}

export class DiskStatsDto {
  @IsNumber() @Min(0) @Max(MAX_BYTES) totalBytes!: number;
  @IsNumber() @Min(0) @Max(MAX_BYTES) freeBytes!: number;
}

/** Counters since boot, summed over the real network interfaces. */
export class NetStatsDto {
  @IsNumber() @Min(0) @Max(MAX_BYTES) rxBytes!: number;
  @IsNumber() @Min(0) @Max(MAX_BYTES) txBytes!: number;
}

export class StatsDto {
  @IsOptional() @IsNumber() @Min(0) @Max(100) cpu?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(100000) load?: number | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => MemoryStatsDto)
  memory?: MemoryStatsDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => DiskStatsDto)
  disk?: DiskStatsDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => NetStatsDto)
  net?: NetStatsDto | null;
}

/** Who is online on a Minecraft server. The names are limited here, a server can send anything. */
export class PlayersDto {
  @IsInt() @Min(0) @Max(MAX_PLAYERS) online!: number;
  @IsInt() @Min(0) @Max(MAX_PLAYERS) max!: number;
  @IsArray() @ArrayMaxSize(MAX_SAMPLE_NAMES) @IsString({ each: true }) @MaxLength(MAX_PLAYER_NAME, { each: true }) sample!: string[];
}

/** Extra facts of a check, bounded because they come from servers the agent does not control. */
export class CheckDetailsDto {
  @IsOptional() @ValidateNested() @Type(() => PlayersDto) players?: PlayersDto;
  @IsOptional() @IsString() @MaxLength(60) version?: string;
  @IsOptional() @IsString() @MaxLength(120) motd?: string;
  @IsOptional() @IsDateString() certExpiresAt?: string;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000) restarts?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(MAX_BYTES) memoryBytes?: number;
  @IsOptional() @IsDateString() activeSince?: string;
  @IsOptional() @IsString() @MaxLength(500) redirectedTo?: string;
}

/** What one health check measured. The body preview is only shown for a test in the add sheet, never stored. */
export class HealthResultDto {
  @IsBoolean() ok!: boolean;
  @IsBoolean() slow!: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(999) statusCode?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(3_600_000) latencyMs?: number | null;
  @IsOptional() @IsString() @MaxLength(300) error?: string | null;
  @IsOptional() @IsIn(AGENT_REASONS) reason?: AgentReason | null;
  @IsOptional() @IsBoolean() processRunning?: boolean | null;
  @IsOptional() @IsString() @MaxLength(200) bodyPreview?: string | null;

  /** Missing from agents older than 1.4.0. */
  @IsOptional()
  @ValidateNested()
  @Type(() => CheckDetailsDto)
  details?: CheckDetailsDto | null;
}

export class CheckReportDto extends HealthResultDto {
  @IsString() @MaxLength(60) serviceId!: string;
  @IsDateString() checkedAt!: string;
}

export class DiscoveredReportDto {
  @IsString() @MaxLength(120) key!: string;
  @IsIn(["process", "docker"]) via!: "process" | "docker";
  @IsString() @MaxLength(120) name!: string;
  /** Missing from agents older than 1.3.0. */
  @IsOptional() @IsIn(NAME_SOURCES) nameSource?: (typeof NAME_SOURCES)[number];
  /** Missing from agents older than 1.4.0, which only find web addresses. */
  @IsOptional() @IsIn(CHECK_KINDS) kind?: CheckKind;
  /** Null for a container that publishes no port. */
  @IsOptional() @IsInt() @Min(1) @Max(65535) port?: number | null;
  @IsOptional() @IsString() @MaxLength(300) command?: string | null;
  @IsOptional() @IsString() @MaxLength(300) directory?: string | null;
  @IsOptional() @IsString() @MaxLength(120) healthPath?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(999) statusCode?: number | null;
  /** Always sent, for backends before 0.14.0 it is the only address. */
  @IsString() @MaxLength(500) suggestedUrl!: string;
  @IsOptional() @IsString() @MaxLength(500) suggestedTarget?: string;
  @IsOptional() @ValidateNested() @Type(() => CheckDetailsDto) details?: CheckDetailsDto | null;
}

export class CommandResultDto {
  @IsString() @MaxLength(60) commandId!: string;

  /** Only `test` and `check` commands have one. A `discover` answer is the `discovered` list of the same report. */
  @IsOptional()
  @ValidateNested()
  @Type(() => HealthResultDto)
  result?: HealthResultDto | null;
}

export class AgentReportDto {
  @IsString() @MaxLength(32) version!: string;

  @ValidateNested()
  @Type(() => HostInfoDto)
  info!: HostInfoDto;

  @ValidateNested()
  @Type(() => StatsDto)
  stats!: StatsDto;

  @IsArray()
  @ArrayMaxSize(MAX_CHECKS_PER_REPORT)
  @ValidateNested({ each: true })
  @Type(() => CheckReportDto)
  checks!: CheckReportDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => DiscoveredReportDto)
  discovered?: DiscoveredReportDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_RESULTS_PER_REPORT)
  @ValidateNested({ each: true })
  @Type(() => CommandResultDto)
  results?: CommandResultDto[];
}
