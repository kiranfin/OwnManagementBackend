import { sourceGenres } from "./lookup-genres";
import { fetchJson } from "./lookup-http";
import { ProviderResult, SourceEpisode, SourceSchedule } from "./lookup.types";

const RESULTS_PER_SOURCE = 6;
const TVMAZE_URL = "https://api.tvmaze.com";
/** An episode without a time of day airs at noon UTC, so the day is the same in every European time zone. */
const NOON_UTC = "T12:00:00Z";

type TvMazeSearchResult = Array<{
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

/** An entry of `/shows/:id/episodes`. Specials have no number and are skipped. */
export type TvMazeEpisode = {
  airdate?: string | null;
  airstamp?: string | null;
  name?: string | null;
  number?: number | null;
  season: number;
};

/** Series search of TVMaze (no key needed). */
export async function searchTvMaze(term: string): Promise<ProviderResult[]> {
  const url = new URL(`${TVMAZE_URL}/search/shows`);
  url.searchParams.set("q", term);
  const data = await fetchJson<TvMazeSearchResult>(url);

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

/** Maps the episode list of TVMaze to the neutral schedule. Exported for tests. */
export function toSourceSchedule(episodes: TvMazeEpisode[]): SourceSchedule {
  const mapped = episodes.flatMap((episode): SourceEpisode[] => {
    if (!episode.number) return [];

    return [{ airsAt: airTime(episode), number: episode.number, season: episode.season, title: episode.name?.trim() || null }];
  });

  return { episodes: mapped, releaseDate: null, totalEpisodes: mapped.length || null };
}

/** Every regular episode of a show with season, number, title and air time. */
export async function fetchTvMazeSchedule(showId: string): Promise<SourceSchedule> {
  return toSourceSchedule(await fetchJson<TvMazeEpisode[]>(new URL(`${TVMAZE_URL}/shows/${showId}/episodes`)));
}

function airTime(episode: TvMazeEpisode): Date | null {
  if (episode.airstamp) {
    const stamp = new Date(episode.airstamp);
    if (!Number.isNaN(stamp.getTime())) return stamp;
  }

  return isIsoDate(episode.airdate) ? new Date(`${episode.airdate}${NOON_UTC}`) : null;
}

function isIsoDate(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function yearOf(value: string | null | undefined) {
  const year = value ? Number(value.slice(0, 4)) : NaN;
  return Number.isInteger(year) ? year : null;
}
