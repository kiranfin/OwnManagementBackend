import { sourceGenres } from "./lookup-genres";
import { fetchJson } from "./lookup-http";
import { ProviderResult, SourceEpisode, SourceSchedule } from "./lookup.types";

const RESULTS_PER_SOURCE = 6;
const ANILIST_URL = "https://graphql.anilist.co";
/** Upcoming episodes read per sync. AniList lists at most 50 per page, a season never has more. */
const UPCOMING_PER_SYNC = 50;
/** Anime have one season on AniList, every sequel is its own entry. */
const ANIME_SEASON = 1;
const MS_PER_SECOND = 1000;
/** Long runners (One Piece, 1180 episodes) get no undated rows for the past, only the upcoming dated ones. */
const MAX_UNDATED_EPISODES = 200;

type AniListDate = { day: number | null; month: number | null; year: number | null };

type AniListSearchResponse = {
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

/** What the schedule query returns for one anime. Exported for tests. */
export type AniListSchedule = {
  episodes: number | null;
  nextAiringEpisode: { airingAt: number; episode: number } | null;
  upcoming: Array<{ airingAt: number; episode: number }>;
};

type AniListScheduleResponse = {
  data?: {
    Media?: {
      airingSchedule?: { nodes?: Array<{ airingAt: number; episode: number }> };
      episodes: number | null;
      nextAiringEpisode: { airingAt: number; episode: number } | null;
    } | null;
  };
  errors?: Array<{ message: string }>;
};

const SEARCH_QUERY = `query ($search: String, $perPage: Int) {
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

const SCHEDULE_QUERY = `query ($id: Int, $perPage: Int) {
  Media(id: $id, type: ANIME) {
    episodes
    nextAiringEpisode { episode airingAt }
    airingSchedule(notYetAired: true, perPage: $perPage) { nodes { episode airingAt } }
  }
}`;

async function postGraphQl<T extends { errors?: Array<{ message: string }> }>(query: string, variables: object): Promise<T> {
  const data = await fetchJson<T>(new URL(ANILIST_URL), undefined, { body: JSON.stringify({ query, variables }), method: "POST" });

  if (data.errors?.length) throw new Error(data.errors[0].message);

  return data;
}

/** Anime search of AniList (no key needed). */
export async function searchAniList(term: string): Promise<ProviderResult[]> {
  const data = await postGraphQl<AniListSearchResponse>(SEARCH_QUERY, { perPage: RESULTS_PER_SOURCE, search: term });

  return (data.data?.Page?.media ?? []).map((media): ProviderResult => {
    const title = media.title.english ?? media.title.romaji ?? media.title.native ?? "";
    const original = media.title.romaji && media.title.romaji !== title ? media.title.romaji : null;
    const start = media.startDate;
    const releaseDate = start?.year && start.month && start.day ? `${start.year}-${pad(start.month)}-${pad(start.day)}` : null;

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

/**
 * Maps the AniList answer to the schedule: the upcoming episodes with their air time, and the episodes before the
 * first upcoming one (or all of them for a finished show) without a date, so the user can tick them off.
 */
export function toAnimeSchedule(media: AniListSchedule): SourceSchedule {
  const upcoming = [...media.upcoming].sort((a, b) => a.episode - b.episode);
  const firstUpcoming = media.nextAiringEpisode?.episode ?? upcoming[0]?.episode ?? null;
  const airedCount = firstUpcoming === null ? (media.episodes ?? 0) : firstUpcoming - 1;
  const undatedCount = airedCount > MAX_UNDATED_EPISODES ? 0 : Math.max(airedCount, 0);
  const aired: SourceEpisode[] = Array.from({ length: undatedCount }, (_, index) => ({
    airsAt: null,
    number: index + 1,
    season: ANIME_SEASON,
    title: null
  }));
  const dated: SourceEpisode[] = upcoming.map((entry) => ({
    airsAt: new Date(entry.airingAt * MS_PER_SECOND),
    number: entry.episode,
    season: ANIME_SEASON,
    title: null
  }));

  return { episodes: [...aired, ...dated], releaseDate: null, totalEpisodes: media.episodes };
}

/** Upcoming air times and the episode count of one anime. */
export async function fetchAniListSchedule(id: string): Promise<SourceSchedule> {
  const data = await postGraphQl<AniListScheduleResponse>(SCHEDULE_QUERY, { id: Number(id), perPage: UPCOMING_PER_SYNC });
  const media = data.data?.Media;

  if (!media) throw new Error(`AniList does not know anime ${id}`);

  return toAnimeSchedule({
    episodes: media.episodes,
    nextAiringEpisode: media.nextAiringEpisode,
    upcoming: media.airingSchedule?.nodes ?? []
  });
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}
