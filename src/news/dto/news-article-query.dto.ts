import { IsString, MaxLength } from "class-validator";

export class NewsArticleQueryDto {
  /** api2u JSON url from `detailsUrl` of a feed item. The service only accepts www.tagesschau.de/api2u. */
  @IsString()
  @MaxLength(500)
  url!: string;
}
