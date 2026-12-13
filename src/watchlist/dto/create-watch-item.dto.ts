import { MediaType, WatchStatus } from "@prisma/client";
import { EXTERNAL_ID_PATTERN } from "../sync/external-id";
import { ArrayMaxSize, IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min } from "class-validator";

export class CreateWatchItemDto {
  @IsString()
  @MaxLength(180)
  title!: string;

  @IsEnum(MediaType)
  mediaType!: MediaType;

  @IsOptional()
  @IsEnum(WatchStatus)
  status?: WatchStatus;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  platform?: string;

  @IsOptional()
  @IsDateString()
  releaseDate?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  progress?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  totalEpisodes?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  rating?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  genres?: string[];

  /** Link to a cover image. null removes the cover. */
  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(2000)
  coverUrl?: string | null;

  /** Id of the lookup result the entry was picked from (`TVMAZE:44933`, `ANILIST:21`, `IMDB:tt0111161`). */
  @IsOptional()
  @Matches(EXTERNAL_ID_PATTERN)
  externalId?: string;
}
