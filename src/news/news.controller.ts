import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { NewsArticleQueryDto } from "./dto/news-article-query.dto";
import { NewsQueryDto } from "./dto/news-query.dto";
import { NewsService } from "./news.service";

@UseGuards(JwtAuthGuard)
@Controller("news")
export class NewsController {
  constructor(private readonly newsService: NewsService) {}

  /** Headlines of one feed (top, a ressort or the region). Cached 15 minutes per feed. */
  @Get()
  getFeed(@Query() query: NewsQueryDto) {
    return this.newsService.getFeed(query.feed ?? "top");
  }

  /** Full article as simple blocks, for the article screen in the app. Cached one hour. */
  @Get("article")
  getArticle(@Query() query: NewsArticleQueryDto) {
    return this.newsService.getArticle(query.url);
  }
}
