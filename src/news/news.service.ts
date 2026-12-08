import { BadGatewayException, BadRequestException, HttpException, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { normalizeArticleUrl, parseArticle, TagesschauArticle } from "./news.article";
import { NewsArticle, NewsFeed, NewsFeedId, NewsItem } from "./news.types";

const API_BASE_URL = "https://www.tagesschau.de/api2u/";
const REQUEST_TIMEOUT_MS = 9000;
/** 7 feeds every 15 minutes are at most 28 requests per hour. */
const FEED_CACHE_TTL_MS = 15 * 60 * 1000;
const ARTICLE_CACHE_TTL_MS = 60 * 60 * 1000;
const ARTICLE_CACHE_MAX = 150;
const MAX_ITEMS = 40;

/**
 * tagesschau allows at most 60 requests per hour. The backend stays at 50 in total and lets articles
 * use only 40 of them, so the feeds always have room (they also fall back to their last good copy).
 */
const UPSTREAM_LIMIT_PER_HOUR = 50;
const ARTICLE_LIMIT_PER_HOUR = 40;
const HOUR_MS = 60 * 60 * 1000;

/** 1 = Baden-Württemberg. Fixed for now, could become a setting later. */
const REGION_ID = 1;
/** Regional items all carry the state name as topline, which says nothing inside the region feed. */
const REGION_NAME = "Baden-Württemberg";

const FEED_PATHS: Record<NewsFeedId, string> = {
  ausland: "news/?ressort=ausland",
  inland: "news/?ressort=inland",
  region: `news/?regions=${REGION_ID}`,
  sport: "news/?ressort=sport",
  // The homepage path answers with a 308 when it has a trailing slash.
  top: "homepage",
  wirtschaft: "news/?ressort=wirtschaft",
  wissen: "news/?ressort=wissen"
};

type CacheEntry<T> = {
  expiresAt: number;
  value: Promise<T>;
};

/** A feed item. The homepage items also carry the whole article in `content`. */
type TagesschauItem = TagesschauArticle & {
  breakingNews?: boolean;
  externalId?: string;
  firstSentence?: string;
  sophoraId?: string;
};

function clean(value: string | undefined) {
  const text = value?.replace(/\s+/g, " ").trim();
  return text ? text : null;
}

function toItem(raw: TagesschauItem): NewsItem | null {
  const title = clean(raw.title);
  const url = clean(raw.shareURL) ?? clean(raw.detailsweb);
  if (!title || !url) return null;

  const variants = raw.teaserImage?.imageVariants ?? {};

  return {
    breaking: raw.breakingNews === true,
    detailsUrl: normalizeArticleUrl(raw.details),
    id: clean(raw.sophoraId) ?? clean(raw.externalId) ?? url,
    imageUrl: variants["1x1-256"] ?? variants["1x1-432"] ?? null,
    publishedAt: clean(raw.date),
    ressort: clean(raw.ressort),
    storyImageUrl: variants["1x1-840"] ?? variants["1x1-640"] ?? null,
    summary: clean(raw.firstSentence),
    title,
    topline: clean(raw.topline),
    url,
    wideImageUrl: variants["16x9-640"] ?? variants["16x9-512"] ?? null
  };
}

@Injectable()
export class NewsService {
  private readonly logger = new Logger(NewsService.name);
  private readonly feedCache = new Map<NewsFeedId, CacheEntry<NewsFeed>>();
  /** Last successful answer per feed. Served when tagesschau is down or the hourly limit is reached. */
  private readonly lastGood = new Map<NewsFeedId, NewsFeed>();
  private readonly articleCache = new Map<string, CacheEntry<NewsArticle>>();
  /** Start times of the upstream requests in the last hour, oldest first. */
  private readonly requestLog: { at: number; kind: "article" | "feed" }[] = [];

  getFeed(feed: NewsFeedId) {
    const now = Date.now();
    const cached = this.feedCache.get(feed);

    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const value = this.fetchFeed(feed)
      .then((result) => {
        this.lastGood.set(feed, result);
        return result;
      })
      .catch((error: unknown) => {
        const stale = this.lastGood.get(feed);
        if (stale) {
          this.logger.warn(`tagesschau ${feed} failed, serving the last good copy: ${error instanceof Error ? error.message : String(error)}`);
          return stale;
        }

        // Nothing to fall back to, the next request should try again.
        this.feedCache.delete(feed);
        throw error;
      });

    this.feedCache.set(feed, { expiresAt: now + FEED_CACHE_TTL_MS, value });
    return value;
  }

  getArticle(rawUrl: string) {
    const url = normalizeArticleUrl(rawUrl);
    if (!url) {
      throw new BadRequestException("Kein tagesschau Artikel");
    }

    const now = Date.now();
    const cached = this.articleCache.get(url);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const value = this.fetchJson<TagesschauArticle>(url, "article")
      .then((raw) => {
        if (!raw || !Array.isArray(raw.content)) {
          throw new BadGatewayException("Artikel hat keinen Inhalt");
        }
        return parseArticle(raw, url);
      })
      .catch((error: unknown) => {
        this.articleCache.delete(url);
        throw error;
      });

    this.storeArticle(url, value, now);
    return value;
  }

  private storeArticle(url: string, value: Promise<NewsArticle>, now: number) {
    this.articleCache.delete(url);
    this.articleCache.set(url, { expiresAt: now + ARTICLE_CACHE_TTL_MS, value });

    for (const [key, entry] of this.articleCache) {
      if (this.articleCache.size <= ARTICLE_CACHE_MAX && entry.expiresAt > now) break;
      // Map keeps insertion order, so the first entries are the oldest.
      this.articleCache.delete(key);
    }
  }

  private async fetchFeed(feed: NewsFeedId): Promise<NewsFeed> {
    const body = await this.fetchJson<{ news?: unknown }>(new URL(FEED_PATHS[feed], API_BASE_URL).toString(), "feed");
    const rawItems = Array.isArray(body?.news) ? (body.news as TagesschauItem[]) : [];
    const seen = new Set<string>();
    const items: NewsItem[] = [];
    const now = Date.now();

    for (const raw of rawItems) {
      const item = toItem(raw);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      if (feed === "region" && item.topline === REGION_NAME) item.topline = null;

      // Homepage items already contain the whole article. Keeping it saves a request when it is opened.
      if (item.detailsUrl && Array.isArray(raw.content) && raw.content.length && !this.articleCache.has(item.detailsUrl)) {
        this.storeArticle(item.detailsUrl, Promise.resolve(parseArticle(raw, item.detailsUrl)), now);
      }

      items.push(item);
      if (items.length >= MAX_ITEMS) break;
    }

    return { feed, fetchedAt: new Date().toISOString(), items };
  }

  /** Counts the request against the hourly limit, or throws when there is no room left. */
  private takeBudget(kind: "article" | "feed") {
    const now = Date.now();
    while (this.requestLog.length && this.requestLog[0].at <= now - HOUR_MS) this.requestLog.shift();

    const articles = this.requestLog.filter((entry) => entry.kind === "article").length;
    if (this.requestLog.length >= UPSTREAM_LIMIT_PER_HOUR || (kind === "article" && articles >= ARTICLE_LIMIT_PER_HOUR)) {
      throw new ServiceUnavailableException("Stündliches Limit der tagesschau erreicht, bitte später nochmal versuchen");
    }

    this.requestLog.push({ at: now, kind });
  }

  private async fetchJson<T>(url: string, kind: "article" | "feed"): Promise<T | null> {
    this.takeBudget(kind);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "OwnManagement/0.1" },
        signal: controller.signal
      });

      if (!response.ok) {
        throw new BadGatewayException(`Nachrichten konnten nicht geladen werden: HTTP ${response.status}`);
      }

      return (await response.json()) as T | null;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      const reason = error instanceof Error ? error.message : "unknown error";
      throw new BadGatewayException(`Nachrichten konnten nicht geladen werden: ${reason}`);
    } finally {
      clearTimeout(timeout);
    }
  }
}
