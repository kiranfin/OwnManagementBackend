import { MediaType } from "@prisma/client";

export type WatchLookupSource = "ANILIST" | "IMDB" | "TVMAZE";

export type WatchLookupResult = {
  coverUrl: string | null;
  genres: string[];
  /** Unique per source, e.g. "TVMAZE:44933". */
  id: string;
  mediaType: MediaType;
  /** Genres and release date are loaded with GET /watchlist/lookup/details when this result is picked. */
  needsDetails: boolean;
  originalTitle: string | null;
  platform: string | null;
  /** YYYY-MM-DD, only when the exact day is known. */
  releaseDate: string | null;
  source: WatchLookupSource;
  title: string;
  totalEpisodes: number | null;
  year: number | null;
};

/** A genre as the source names it (English) plus the German name the app shows. */
export type LookupGenre = { de: string; en: string };

export type ProviderResult = Omit<WatchLookupResult, "genres"> & { genres: LookupGenre[] };

export type WatchLookupDetails = { genres: string[]; releaseDate: string | null };

/** One episode as a source lists it. `title` is null when the source has no name for it. */
export type SourceEpisode = { airsAt: Date | null; number: number; season: number; title: string | null };

/** What a sync reads from a source. `totalEpisodes` and `releaseDate` are null when the source does not know them. */
export type SourceSchedule = { episodes: SourceEpisode[]; releaseDate: Date | null; totalEpisodes: number | null };
