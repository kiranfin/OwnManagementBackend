import { MediaType } from "@prisma/client";
import { ArrayMaxSize, IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUrl, Matches, MaxLength, Min } from "class-validator";
import { EXTERNAL_ID_PATTERN } from "../sync/external-id";

/**
 * The lookup result an entry is linked to. Only `externalId` is required. The other fields are what the result knows about the
 * title: they fill what the entry is still missing, they never overwrite what the user typed or uploaded.
 */
export class LinkWatchItemDto {
  /** Id of a lookup result: `TVMAZE:44933`, `ANILIST:21` or `IMDB:tt0111161`. */
  @Matches(EXTERNAL_ID_PATTERN)
  externalId!: string;

  /** Type of the result. The entry is switched to it, because a result of another source could not be linked otherwise. */
  @IsOptional()
  @IsEnum(MediaType)
  mediaType?: MediaType;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  platform?: string;

  @IsOptional()
  @IsDateString()
  releaseDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  totalEpisodes?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  genres?: string[];

  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(2000)
  coverUrl?: string;
}
