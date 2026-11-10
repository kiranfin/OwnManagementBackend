import { IsIn, IsOptional } from "class-validator";
import { NEWS_FEEDS, NewsFeedId } from "../news.types";

export class NewsQueryDto {
  @IsOptional()
  @IsIn(NEWS_FEEDS)
  feed?: NewsFeedId;
}
