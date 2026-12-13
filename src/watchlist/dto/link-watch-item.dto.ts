import { Matches } from "class-validator";
import { EXTERNAL_ID_PATTERN } from "../sync/external-id";

export class LinkWatchItemDto {
  /** Id of a lookup result: `TVMAZE:44933`, `ANILIST:21` or `IMDB:tt0111161`. */
  @Matches(EXTERNAL_ID_PATTERN)
  externalId!: string;
}
