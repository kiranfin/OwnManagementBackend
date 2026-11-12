import { MediaType } from "@prisma/client";
import { IsEnum, IsString, MaxLength, MinLength } from "class-validator";

export class CreateWatchGenreDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name!: string;

  @IsEnum(MediaType)
  mediaType!: MediaType;
}

/** Query parameters of DELETE /watchlist/genres. */
export class RemoveWatchGenreQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name!: string;

  @IsEnum(MediaType)
  mediaType!: MediaType;
}
