import { BadGatewayException, BadRequestException, Injectable, Logger } from "@nestjs/common";
import { MediaType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { WatchLookupQueryDto } from "../dto/watch-lookup-query.dto";

/**
 * Finds movies, series and anime in public databases so a new watchlist entry can be filled in automatically.
 * All sources work without an API key:
 * - Movies: IMDb title suggestions (title, year, poster). Genres and the German release date come from Wikidata,
 *   but only once a movie is picked (`details`), because Wikidata limits how often it may be asked.
 * - Series: TVMaze (genres, premiere, network or streaming service, poster).
 * - Anime: AniList (genres, start date, episode count, cover).
 */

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
type LookupGenre = { de: string; en: string };

type ProviderResult = Omit<WatchLookupResult, "genres"> & { genres: LookupGenre[] };

export type WatchLookupDetails = { genres: string[]; releaseDate: string | null };

type MovieDetails = { genres: LookupGenre[]; releaseDate: string | null };

type CacheEntry<T> = { expiresAt: number; value: T };

const REQUEST_TIMEOUT_MS = 7000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DETAILS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;
const RESULTS_PER_SOURCE = 6;
const MAX_RESULTS = 15;
/** Fuzzy matches fill the list up to this many results. */
const MIN_FUZZY_FILL = 5;
/** Wikidata asks automated clients for a descriptive user agent. */
const USER_AGENT = "OwnManagement-Watchlist/1.0";

/** English genre words of all sources mapped to the German names used in the app. */
const GENRE_DE: Record<string, string> = {
  action: "Action",
  adult: "Erwachsene",
  adventure: "Abenteuer",
  animated: "Animation",
  animation: "Animation",
  anime: "Anime",
  biographical: "Biografie",
  biography: "Biografie",
  children: "Kinder",
  "children's": "Kinder",
  comedy: "Komödie",
  crime: "Krimi",
  diy: "Heimwerken",
  documentary: "Dokumentation",
  drama: "Drama",
  ecchi: "Ecchi",
  espionage: "Spionage",
  family: "Familie",
  fantasy: "Fantasy",
  food: "Kochen",
  heist: "Heist",
  historical: "Historie",
  history: "Historie",
  horror: "Horror",
  legal: "Justiz",
  "mahou shoujo": "Mahou Shoujo",
  martial: "Kampfkunst",
  mecha: "Mecha",
  medical: "Medizin",
  music: "Musik",
  musical: "Musical",
  mystery: "Mystery",
  nature: "Natur",
  psychological: "Psycho",
  romance: "Romantik",
  romantic: "Romantik",
  satire: "Satire",
  "sci-fi": "Science-Fiction",
  "science fiction": "Science-Fiction",
  "science-fiction": "Science-Fiction",
  "slice of life": "Slice of Life",
  sport: "Sport",
  sports: "Sport",
  spy: "Spionage",
  superhero: "Superhelden",
  supernatural: "Übernatürlich",
  thriller: "Thriller",
  travel: "Reisen",
  war: "Krieg",
  western: "Western"
};

/** Anime genres that are never suggested. */
const HIDDEN_GENRES = new Set(["hentai"]);

@Injectable()
export class WatchLookupService {
  private readonly cache = new Map<string, CacheEntry<ProviderResult[]>>();
  private readonly detailsCache = new Map<string, CacheEntry<MovieDetails>>();
  private readonly logger = new Logger(WatchLookupService.name);

  constructor(private readonly prisma: PrismaService) {}

  async search(userId: string, query: WatchLookupQueryDto): Promise<WatchLookupResult[]> {
    const term = query.q.trim();
    const types: MediaType[] = query.mediaType ? [query.mediaType] : ["MOVIE", "SERIES", "ANIME"];

    const settled = await Promise.allSettled(types.map((type) => this.cached(type, term)));
    const lists = settled.flatMap((entry, index) => {
      if (entry.status === "fulfilled") {
        // TVMaze also knows many anime. AniList has better data for them, so they are not listed twice.
        const withoutAnime = types[index] === "SERIES" && types.includes("ANIME");
        return [withoutAnime ? entry.value.filter((result) => !result.genres.some((genre) => genre.en.toLowerCase() === "anime")) : entry.value];
      }
      this.logger.warn(`Lookup for ${types[index]} failed: ${entry.reason instanceof Error ? entry.reason.message : entry.reason}`);
      return [];
    });

    if (!lists.length) throw new BadGatewayException("Die Film- und Seriensuche ist gerade nicht erreichbar");

    const merged = rank(lists, term).slice(0, MAX_RESULTS).map((result) => this.withCachedDetails(result));
    return this.resolveGenres(userId, merged);
  }

  /** Fills in movie details that were already loaded once, so a picked movie does not need a second request. */
  private withCachedDetails(result: ProviderResult): ProviderResult {
    if (!result.needsDetails) return result;
    const cached = this.detailsCache.get(result.id.replace(/^IMDB:/, ""));
    if (!cached || cached.expiresAt <= Date.now()) return result;
    return { ...result, genres: cached.value.genres, needsDetails: false, releaseDate: cached.value.releaseDate };
  }

  /** Genres and release date of a picked result whose `needsDetails` is set (IMDb movies). */
  async details(userId: string, id: string): Promise<WatchLookupDetails> {
    const imdbId = /^IMDB:(tt\d{5,12})$/.exec(id)?.[1];
    if (!imdbId) throw new BadRequestException("Unbekannter Suchtreffer");

    const now = Date.now();
    let details = this.detailsCache.get(imdbId);
    if (!details || details.expiresAt <= now) {
      const value = (await this.movieDetails([imdbId]).catch((error: unknown) => {
        this.logger.warn(`Wikidata lookup failed: ${error instanceof Error ? error.message : String(error)}`);
        throw new BadGatewayException("Genres und Release Date konnten gerade nicht geladen werden");
      })).get(imdbId) ?? { genres: [], releaseDate: null };

      if (this.detailsCache.size >= CACHE_MAX_ENTRIES) this.detailsCache.delete(this.detailsCache.keys().next().value!);
      details = { expiresAt: now + DETAILS_CACHE_TTL_MS, value };
      this.detailsCache.set(imdbId, details);
    }

    const [resolved] = await this.resolveGenres(userId, [{ genres: details.value.genres, mediaType: "MOVIE" }]);
    return { genres: resolved.genres, releaseDate: details.value.releaseDate };
  }

  private async cached(type: MediaType, term: string) {
    const key = `${type}:${term.toLowerCase()}`;
    const now = Date.now();
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > now) return hit.value;

    const value = type === "MOVIE" ? await this.searchMovies(term) : type === "SERIES" ? await this.searchSeries(term) : await this.searchAnime(term);

    // A Map keeps insertion order, so the first key is the oldest entry.
    if (this.cache.size >= CACHE_MAX_ENTRIES) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, { expiresAt: now + CACHE_TTL_MS, value });
    return value;
  }

  /**
   * Uses the genre names the user already has (ignoring case, German or English),
   * so a lookup does not create "Comedy" next to an existing "Komödie" or the other way around.
   */
  private async resolveGenres<T extends { genres: LookupGenre[]; mediaType: MediaType }>(
    userId: string,
    results: T[]
  ): Promise<Array<Omit<T, "genres"> & { genres: string[] }>> {
    if (!results.some((result) => result.genres.length)) return results.map((result) => ({ ...result, genres: [] as string[] }));

    const [genres, items] = await Promise.all([
      this.prisma.watchGenre.findMany({ select: { mediaType: true, name: true }, where: { userId } }),
      this.prisma.watchItem.findMany({ select: { genres: true, mediaType: true }, where: { genres: { isEmpty: false }, userId } })
    ]);

    const known = new Map<string, string>();
    const remember = (mediaType: MediaType, name: string) => {
      const key = `${mediaType}:${name.toLowerCase()}`;
      if (!known.has(key)) known.set(key, name);
    };
    for (const genre of genres) remember(genre.mediaType, genre.name);
    for (const item of items) for (const name of item.genres) remember(item.mediaType, name);

    return results.map((result) => {
      const names: string[] = [];
      for (const genre of result.genres) {
        const name =
          known.get(`${result.mediaType}:${genre.de.toLowerCase()}`) ?? known.get(`${result.mediaType}:${genre.en.toLowerCase()}`) ?? genre.de;
        if (!names.some((entry) => entry.toLowerCase() === name.toLowerCase())) names.push(name);
      }
      return { ...result, genres: names };
    });
  }

  private async searchMovies(term: string): Promise<ProviderResult[]> {
    type ImdbSuggestion = {
      d?: Array<{ i?: { imageUrl?: string }; id?: string; l?: string; qid?: string; y?: number }>;
    };

    // The suggestion endpoint expects a lower case term without special characters in the path.
    const slug = term.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
    if (!slug) return [];

    const data = await fetchJson<ImdbSuggestion>(new URL(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(slug)}.json`));
    const movies = (data.d ?? [])
      .filter((entry) => entry.id?.startsWith("tt") && entry.l && (entry.qid === "movie" || entry.qid === "tvMovie"))
      .slice(0, RESULTS_PER_SOURCE);

    return movies.map((movie) => ({
      coverUrl: imdbImage(movie.i?.imageUrl),
      genres: [],
      id: `IMDB:${movie.id}`,
      mediaType: "MOVIE",
      needsDetails: true,
      originalTitle: null,
      platform: null,
      releaseDate: null,
      source: "IMDB",
      title: movie.l!,
      totalEpisodes: null,
      year: movie.y ?? null
    }));
  }

  /** Genres and the German (or else the first) cinema release of the given IMDb ids. */
  private async movieDetails(imdbIds: string[]): Promise<Map<string, MovieDetails>> {
    type SparqlValue = { value: string };
    type SparqlResponse = {
      results: { bindings: Array<{ country?: SparqlValue; date?: SparqlValue; genreLabel?: SparqlValue; imdb: SparqlValue; precision?: SparqlValue }> };
    };

    const values = imdbIds.map((id) => `"${id.replace(/[^a-z0-9]/gi, "")}"`).join(" ");
    const query = `SELECT ?imdb ?genreLabel ?date ?precision ?country WHERE {
      VALUES ?imdb { ${values} }
      ?film wdt:P345 ?imdb .
      {
        ?film wdt:P136 ?genre .
        ?genre rdfs:label ?genreLabel .
        FILTER(LANG(?genreLabel) = "en")
      } UNION {
        ?film p:P577 ?statement .
        ?statement wikibase:rank ?rank .
        FILTER(?rank != wikibase:DeprecatedRank)
        ?statement psv:P577 [ wikibase:timeValue ?date ; wikibase:timePrecision ?precision ] .
        OPTIONAL { ?statement pq:P291 ?place . ?place wdt:P297 ?country . }
      }
    }`;

    const url = new URL("https://query.wikidata.org/sparql");
    url.searchParams.set("query", query);
    const data = await fetchJson<SparqlResponse>(url, { Accept: "application/sparql-results+json" });

    const byId = new Map<string, { dates: Array<{ country: string | null; date: string }>; genres: LookupGenre[] }>();
    for (const row of data.results.bindings) {
      const id = row.imdb.value;
      const entry = byId.get(id) ?? { dates: [], genres: [] };
      byId.set(id, entry);

      if (row.genreLabel) {
        for (const genre of wikidataGenres(row.genreLabel.value)) {
          if (!entry.genres.some((known) => known.de === genre.de)) entry.genres.push(genre);
        }
      }

      // Precision 11 means the exact day is known.
      if (row.date && Number(row.precision?.value) >= 11) {
        entry.dates.push({ country: row.country?.value ?? null, date: row.date.value.slice(0, 10) });
      }
    }

    const result = new Map<string, MovieDetails>();
    for (const [id, entry] of byId) {
      const german = entry.dates.filter((date) => date.country === "DE").map((date) => date.date).sort()[0];
      const general = entry.dates.filter((date) => !date.country).map((date) => date.date).sort()[0];
      const earliest = entry.dates.map((date) => date.date).sort()[0];
      result.set(id, { genres: entry.genres.slice(0, 5), releaseDate: german ?? general ?? earliest ?? null });
    }
    return result;
  }

  private async searchSeries(term: string): Promise<ProviderResult[]> {
    type TvMazeResult = Array<{
      show: {
        genres?: string[];
        id: number;
        image?: { medium?: string; original?: string } | null;
        name: string;
        network?: { name?: string } | null;
        premiered?: string | null;
        webChannel?: { name?: string } | null;
      };
    }>;

    const url = new URL("https://api.tvmaze.com/search/shows");
    url.searchParams.set("q", term);
    const data = await fetchJson<TvMazeResult>(url);

    return data.slice(0, RESULTS_PER_SOURCE).map(({ show }) => ({
      coverUrl: show.image?.original ?? show.image?.medium ?? null,
      genres: sourceGenres(show.genres),
      id: `TVMAZE:${show.id}`,
      mediaType: "SERIES",
      needsDetails: false,
      originalTitle: null,
      platform: show.webChannel?.name ?? show.network?.name ?? null,
      releaseDate: isIsoDate(show.premiered) ? show.premiered : null,
      source: "TVMAZE",
      title: show.name,
      totalEpisodes: null,
      year: yearOf(show.premiered)
    }));
  }

  private async searchAnime(term: string): Promise<ProviderResult[]> {
    type AniListDate = { day: number | null; month: number | null; year: number | null };
    type AniListResponse = {
      data?: {
        Page?: {
          media?: Array<{
            coverImage?: { extraLarge?: string | null; large?: string | null };
            episodes: number | null;
            genres?: string[];
            id: number;
            startDate?: AniListDate;
            title: { english: string | null; native: string | null; romaji: string | null };
          }>;
        };
      };
      errors?: Array<{ message: string }>;
    };

    const query = `query ($search: String, $perPage: Int) {
      Page(perPage: $perPage) {
        media(search: $search, type: ANIME, isAdult: false, sort: SEARCH_MATCH) {
          id
          title { romaji english native }
          genres
          episodes
          startDate { year month day }
          coverImage { extraLarge large }
        }
      }
    }`;

    const data = await fetchJson<AniListResponse>(new URL("https://graphql.anilist.co"), undefined, {
      body: JSON.stringify({ query, variables: { perPage: RESULTS_PER_SOURCE, search: term } }),
      method: "POST"
    });

    if (data.errors?.length) throw new Error(data.errors[0].message);

    return (data.data?.Page?.media ?? []).map((media): ProviderResult => {
      const title = media.title.english ?? media.title.romaji ?? media.title.native ?? "";
      const original = media.title.romaji && media.title.romaji !== title ? media.title.romaji : null;
      const start = media.startDate;
      const releaseDate =
        start?.year && start.month && start.day ? `${start.year}-${pad(start.month)}-${pad(start.day)}` : null;

      return {
        coverUrl: media.coverImage?.extraLarge ?? media.coverImage?.large ?? null,
        genres: sourceGenres(media.genres),
        id: `ANILIST:${media.id}`,
        mediaType: "ANIME",
        needsDetails: false,
        originalTitle: original,
        platform: null,
        releaseDate,
        source: "ANILIST",
        title,
        totalEpisodes: media.episodes ?? null,
        year: start?.year ?? null
      };
    }).filter((result) => result.title);
  }
}

/**
 * Orders the results of all sources: exact title matches first, then titles that start with or contain the term,
 * otherwise the order of each source, so the sources alternate.
 * Fuzzy matches (typos) are only kept while there are few real matches.
 */
function rank(lists: ProviderResult[][], term: string) {
  const needle = normalize(term);
  const score = (title: string) => {
    const value = normalize(title);
    if (value === needle) return 0;
    if (value.startsWith(needle)) return 1;
    if (value.includes(needle)) return 2;
    return 3;
  };

  const sorted = lists
    .flatMap((list, listIndex) =>
      list.map((result, index) => ({ index, listIndex, result, score: Math.min(score(result.title), score(result.originalTitle ?? "")) }))
    )
    .sort((a, b) => a.score - b.score || a.index - b.index || a.listIndex - b.listIndex);

  const matches = sorted.filter((entry) => entry.score < 3).length;
  return sorted.filter((entry, position) => entry.score < 3 || position < Math.max(matches, MIN_FUZZY_FILL)).map((entry) => entry.result);
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Genres from TVMaze and AniList. Unknown ones are kept with their English name. */
function sourceGenres(genres: string[] | undefined): LookupGenre[] {
  const result: LookupGenre[] = [];
  for (const genre of genres ?? []) {
    const en = genre.trim();
    if (!en || HIDDEN_GENRES.has(en.toLowerCase())) continue;
    const de = GENRE_DE[en.toLowerCase()] ?? en;
    if (!result.some((entry) => entry.de === de)) result.push({ de, en });
  }
  return result;
}

/**
 * Wikidata names genres like "science fiction film" or "romantic comedy film".
 * Known words are translated, labels that only mean something to film scholars ("epic film") are dropped.
 */
function wikidataGenres(label: string): LookupGenre[] {
  const cleaned = label.toLowerCase().replace(/\b(feature )?film\b/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const whole = GENRE_DE[cleaned];
  if (whole) return [{ de: whole, en: capitalize(cleaned) }];

  return cleaned
    .split(/[\s-]+/)
    .filter((word) => GENRE_DE[word])
    .map((word) => ({ de: GENRE_DE[word], en: capitalize(word) }));
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** IMDb images are huge, the "UX600" variant is enough for a cover. */
function imdbImage(url: string | undefined) {
  if (!url) return null;
  return url.replace(/\._V1_.*\.jpg$/, "._V1_UX600_.jpg");
}

function isIsoDate(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function yearOf(value: string | null | undefined) {
  const year = value ? Number(value.slice(0, 4)) : NaN;
  return Number.isInteger(year) ? year : null;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

async function fetchJson<T>(url: URL, headers?: Record<string, string>, init?: { body: string; method: "POST" }): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      body: init?.body,
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        ...(init ? { "Content-Type": "application/json" } : {}),
        ...headers
      },
      method: init?.method ?? "GET",
      signal: controller.signal
    });

    if (!response.ok) throw new Error(`${url.host} HTTP ${response.status}`);
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new Error(`${url.host} timeout`);
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
