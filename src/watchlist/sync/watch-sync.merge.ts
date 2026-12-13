import { SourceSchedule } from "../lookup/lookup.types";

export type ExistingEpisode = { episodeNumber: number; id: string; releaseDate: Date | null; synced: boolean; title: string };
export type ExistingSeason = { episodes: ExistingEpisode[]; id: string; seasonNumber: number };

export type EpisodeCreate = { episodeNumber: number; releaseDate: Date | null; seasonNumber: number; title: string };
export type EpisodeUpdate = { id: string; releaseDate?: Date; title?: string };

export type NextEpisode = { at: Date; label: string };

export type SyncChanges = {
  create: EpisodeCreate[];
  next: NextEpisode | null;
  /** Season numbers that do not exist yet, with the date of their first episode. */
  newSeasons: Array<{ releaseDate: Date | null; seasonNumber: number }>;
  update: EpisodeUpdate[];
};

/** Name of a new episode when the source has none. Same wording as the manual create. */
export const defaultEpisodeTitle = (number: number) => `Episode ${number}`;

/**
 * Works out what a sync changes. Episodes are matched by season and number. Only episodes with `synced` get their
 * title and date updated, manual ones are left alone, nothing is ever deleted and `watched` is never touched.
 */
export function mergeSchedule(existing: ExistingSeason[], schedule: SourceSchedule, now: Date): SyncChanges {
  const stored = new Map<string, ExistingEpisode>();
  const dates = new Map<string, Date | null>();
  const seasonNumbers = new Set(existing.map((season) => season.seasonNumber));

  for (const season of existing) {
    for (const episode of season.episodes) {
      stored.set(key(season.seasonNumber, episode.episodeNumber), episode);
      dates.set(key(season.seasonNumber, episode.episodeNumber), episode.releaseDate);
    }
  }

  const changes: SyncChanges = { create: [], next: null, newSeasons: [], update: [] };

  for (const source of schedule.episodes) {
    const id = key(source.season, source.number);
    const known = stored.get(id);

    if (!known) {
      if (!seasonNumbers.has(source.season)) {
        seasonNumbers.add(source.season);
        changes.newSeasons.push({ releaseDate: source.airsAt, seasonNumber: source.season });
      }
      changes.create.push({ episodeNumber: source.number, releaseDate: source.airsAt, seasonNumber: source.season, title: source.title ?? defaultEpisodeTitle(source.number) });
      dates.set(id, source.airsAt);
      continue;
    }

    if (!known.synced) continue;

    const update = changedFields(known, source.title, source.airsAt);

    if (update) {
      changes.update.push({ id: known.id, ...update });
      dates.set(id, update.releaseDate ?? known.releaseDate);
    }
  }

  changes.next = nextEpisode(dates, seasonNumbers.size > 1, now);

  return changes;
}

function changedFields(known: ExistingEpisode, title: string | null, airsAt: Date | null) {
  const update: { releaseDate?: Date; title?: string } = {};

  if (title && title !== known.title) update.title = title;
  if (airsAt && airsAt.getTime() !== known.releaseDate?.getTime()) update.releaseDate = airsAt;

  return update.title || update.releaseDate ? update : null;
}

/** The earliest episode that airs after `now`. */
function nextEpisode(dates: Map<string, Date | null>, severalSeasons: boolean, now: Date): NextEpisode | null {
  let best: { at: Date; episode: number; season: number } | null = null;

  for (const [id, at] of dates) {
    if (!at || at <= now || (best && at >= best.at)) continue;

    const [season, episode] = id.split(":").map(Number);
    best = { at, episode, season };
  }

  if (!best) return null;

  return { at: best.at, label: severalSeasons ? `Staffel ${best.season}, Folge ${best.episode}` : `Folge ${best.episode}` };
}

const key = (season: number, episode: number) => `${season}:${episode}`;
