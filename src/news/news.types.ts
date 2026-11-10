export const NEWS_FEEDS = ["top", "inland", "ausland", "wirtschaft", "sport", "wissen", "region"] as const;

export type NewsFeedId = (typeof NEWS_FEEDS)[number];

/** One headline, trimmed down from the tagesschau item (which carries the whole article, videos and tracking). */
export type NewsItem = {
  id: string;
  /** Short line above the title, e.g. "Krieg gegen die Ukraine". */
  topline: string | null;
  title: string;
  /** One sentence summary. Sport items from sportschau.de come without it. */
  summary: string | null;
  publishedAt: string | null;
  /** inland, ausland, wirtschaft, sport, wissen, ... as tagesschau names it. */
  ressort: string | null;
  breaking: boolean;
  /** Square thumbnail, 256 px. */
  imageUrl: string | null;
  /** 16:9 image for the large first item, 640 px. */
  wideImageUrl: string | null;
  /** Square image for the full screen stories, 840 px. Cropped to portrait in the app. */
  storyImageUrl: string | null;
  /** Web article, used for sharing and as the fallback when the article cannot be shown in the app. */
  url: string;
  /** tagesschau JSON of the full article (api2u), for GET /news/article. Null when there is none. */
  detailsUrl: string | null;
};

export type NewsFeed = {
  feed: NewsFeedId;
  fetchedAt: string;
  items: NewsItem[];
};

/** A piece of a paragraph. Links to other tagesschau articles carry `articleUrl`, all other links `webUrl`. */
export type NewsSpan = {
  text: string;
  bold?: true;
  italic?: true;
  articleUrl?: string;
  webUrl?: string;
};

export type NewsBlock =
  /** `lead` is the bold intro paragraph at the top. */
  | { type: "paragraph"; lead: boolean; spans: NewsSpan[] }
  | { type: "heading"; text: string }
  | { type: "quote"; text: string; author: string | null }
  | { type: "image"; url: string; caption: string | null; copyright: string | null }
  /** Box that points to another article. */
  | {
      type: "teaser";
      topline: string | null;
      title: string;
      text: string | null;
      imageUrl: string | null;
      articleUrl: string | null;
      webUrl: string | null;
    }
  /** Box with background info and no link, e.g. "Was ist Elektrifizierung?". */
  | { type: "info"; title: string; spans: NewsSpan[] };

export type NewsRelated = {
  id: string;
  topline: string | null;
  title: string;
  imageUrl: string | null;
  publishedAt: string | null;
  articleUrl: string;
  webUrl: string | null;
};

export type NewsArticle = {
  /** The api2u JSON url, same as the one asked for. */
  url: string;
  webUrl: string;
  topline: string | null;
  title: string;
  publishedAt: string | null;
  ressort: string | null;
  imageUrl: string | null;
  imageCopyright: string | null;
  blocks: NewsBlock[];
  related: NewsRelated[];
  /** The article has videos or audios, which the app does not show. */
  hasMedia: boolean;
  fetchedAt: string;
};
