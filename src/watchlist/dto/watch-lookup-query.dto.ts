import { MediaType } from "@prisma/client";
import { IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";

/** Query parameters of GET /watchlist/lookup. */
export class WatchLookupQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q!: string;

  /** Only search this type. Without it movies, series and anime are searched together. */
  @IsOptional()
  @IsEnum(MediaType)
  mediaType?: MediaType;
}

/** Query parameters of GET /watchlist/lookup/details. */
export class WatchLookupDetailsQueryDto {
  /** The `id` of a search result, e.g. "IMDB:tt1160419". */
  @IsString()
  @Matches(/^IMDB:tt\d{5,12}$/)
  id!: string;
}
