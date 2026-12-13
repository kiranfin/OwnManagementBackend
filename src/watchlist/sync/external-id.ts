import { BadRequestException } from "@nestjs/common";
import { MediaType } from "@prisma/client";
import { WatchLookupSource } from "../lookup/lookup.types";

/** `TVMAZE:44933`, `ANILIST:21` or `IMDB:tt0111161`, the id format of the lookup results. */
export const EXTERNAL_ID_PATTERN = /^(?:(?:TVMAZE|ANILIST):\d{1,9}|IMDB:tt\d{5,12})$/;

const SOURCE_OF_TYPE: Record<MediaType, WatchLookupSource> = { ANIME: "ANILIST", MOVIE: "IMDB", SERIES: "TVMAZE" };

export type ExternalRef = { key: string; source: WatchLookupSource };

export function parseExternalId(externalId: string): ExternalRef {
  const [source, key] = externalId.split(":") as [WatchLookupSource, string];

  return { key, source };
}

/** An anime must come from AniList, a series from TVMaze and a movie from IMDb. */
export function assertSourceMatchesType(mediaType: MediaType, externalId: string): void {
  if (parseExternalId(externalId).source !== SOURCE_OF_TYPE[mediaType]) {
    throw new BadRequestException("Die Datenbank passt nicht zum Typ des Eintrags");
  }
}
