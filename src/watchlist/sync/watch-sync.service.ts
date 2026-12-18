import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { MediaType, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { LinkWatchItemDto } from "../dto/link-watch-item.dto";
import { fetchAniListSchedule } from "../lookup/anilist.client";
import { SourceSchedule } from "../lookup/lookup.types";
import { fetchTvMazeSchedule } from "../lookup/tvmaze.client";
import { WatchLookupService } from "../lookup/watch-lookup.service";
import { normalizeGenres } from "../normalize-genres";
import { watchItemInclude } from "../watch-item-include";
import { assertSourceMatchesType, parseExternalId } from "./external-id";
import { mergeSchedule, NextEpisode, SyncChanges } from "./watch-sync.merge";

/** A second tap on "Jetzt aktualisieren" within this time returns the entry as it is instead of asking the source again. */
const MANUAL_SYNC_COOLDOWN_MS = 60 * 1000;
const NEXT_RELEASE_LABEL = "Erscheint";

/** Keeps episodes, release dates and the next episode of an entry in line with TVMaze, AniList and IMDb. */
@Injectable()
export class WatchSyncService {
  private readonly logger = new Logger(WatchSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly lookup: WatchLookupService
  ) {}

  /**
   * Links an entry to a lookup result (also changes an existing link) and syncs it right away. It works like creating a new
   * entry from the result, only on the old one: type, cover, platform, genres, release date and episode count are overwritten
   * with what the result knows (fields the result does not know stay). Title, notes, status, rating, progress and watched
   * episodes are never touched. A cover that was uploaded is replaced by the one of the result.
   */
  async link(userId: string, id: string, dto: LinkWatchItemDto) {
    const item = await this.findItem(userId, id);
    const mediaType = dto.mediaType ?? item.mediaType;
    assertSourceMatchesType(mediaType, dto.externalId);

    const data: Prisma.WatchItemUpdateInput = { externalId: dto.externalId, mediaType, syncedAt: null };
    if (dto.platform) data.platform = dto.platform;
    // Prisma only takes a full timestamp, the app sends the day (`2020-05-01`).
    if (dto.releaseDate) data.releaseDate = new Date(dto.releaseDate);
    if (dto.totalEpisodes) data.totalEpisodes = dto.totalEpisodes;
    if (dto.coverUrl) data.coverUrl = dto.coverUrl;
    const genres = normalizeGenres(dto.genres ?? (await this.genresOf(userId, dto.externalId)));
    if (genres.length > 0) data.genres = genres;

    // An uploaded cover is replaced by the one of the result, the stored image would otherwise be orphaned.
    if (dto.coverUrl) await this.prisma.watchCover.deleteMany({ where: { watchItemId: id } });
    await this.prisma.watchItem.update({ data, where: { id } });

    return this.sync(userId, id, true);
  }

  /** Movies come without genres from the search, they are read with the same lookup the app uses for a picked movie. */
  private async genresOf(userId: string, externalId: string): Promise<string[]> {
    if (parseExternalId(externalId).source !== "IMDB") return [];

    try {
      return (await this.lookup.details(userId, externalId)).genres;
    } catch (error) {
      // Best effort: the link itself must not fail because Wikidata is slow, the genres can be added by hand later.
      this.logger.warn(`Genres of ${externalId} could not be read: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }

  /**
   * Fills in the episodes of an entry that was just created with a link, so they show up without a manual refresh.
   * If the source is down the entry is returned as it is, the timer picks it up because `syncedAt` is still empty.
   */
  async syncCreated(userId: string, id: string) {
    try {
      return await this.sync(userId, id, true);
    } catch (error) {
      this.logger.warn(`First sync of new watch item ${id} failed, the timer will retry: ${error instanceof Error ? error.message : String(error)}`);
      return this.prisma.watchItem.findUniqueOrThrow({ include: watchItemInclude, where: { id } });
    }
  }

  /** Syncs one entry on request. Without `force` a sync that ran in the last minute is not repeated. */
  async sync(userId: string, id: string, force = false) {
    const item = await this.findItem(userId, id);

    if (!item.externalId) throw new BadRequestException("Der Eintrag ist mit keiner Datenbank verknüpft");

    const recentlySynced = item.syncedAt && Date.now() - item.syncedAt.getTime() < MANUAL_SYNC_COOLDOWN_MS;

    if (!force && recentlySynced) return this.prisma.watchItem.findUniqueOrThrow({ include: watchItemInclude, where: { id } });

    await this.syncItem(id);

    return this.prisma.watchItem.findUniqueOrThrow({ include: watchItemInclude, where: { id } });
  }

  /** Reads the source and applies the changes in one transaction. Used by the request and the timer. */
  async syncItem(id: string, now = new Date()): Promise<void> {
    const item = await this.prisma.watchItem.findUnique({ include: { seasons: { include: { episodes: true } } }, where: { id } });

    if (!item?.externalId) return;

    const schedule = await this.readSource(item.mediaType, item.externalId);
    const changes = mergeSchedule(item.seasons, schedule, now);
    const newReleaseDate = this.movieReleaseUpdate(item, schedule, now);
    const upcoming = changes.next ?? this.upcomingRelease(newReleaseDate ?? item.releaseDate, now);

    await this.prisma.$transaction(async (tx) => {
      await this.applyEpisodes(tx, id, item.seasons, changes);

      await tx.watchItem.update({
        data: {
          nextEpisodeAt: upcoming?.at ?? null,
          nextEpisodeLabel: upcoming?.label ?? null,
          ...(newReleaseDate ? { releaseDate: newReleaseDate } : {}),
          ...(schedule.totalEpisodes ? { totalEpisodes: schedule.totalEpisodes } : {}),
          syncedAt: now
        },
        where: { id }
      });
    });
  }

  private async applyEpisodes(
    tx: Pick<PrismaService, "watchEpisode" | "watchSeason">,
    itemId: string,
    seasons: Array<{ id: string; seasonNumber: number }>,
    changes: SyncChanges
  ) {
    const seasonIds = new Map(seasons.map((season) => [season.seasonNumber, season.id]));

    for (const season of changes.newSeasons) {
      const created = await tx.watchSeason.create({ data: { releaseDate: season.releaseDate, seasonNumber: season.seasonNumber, watchItemId: itemId } });
      seasonIds.set(season.seasonNumber, created.id);
    }

    await tx.watchEpisode.createMany({
      data: changes.create.map((episode) => ({
        episodeNumber: episode.episodeNumber,
        releaseDate: episode.releaseDate,
        seasonId: seasonIds.get(episode.seasonNumber) as string,
        synced: true,
        title: episode.title
      })),
      skipDuplicates: true
    });

    for (const { id, ...data } of changes.update) {
      await tx.watchEpisode.update({ data, where: { id } });
    }
  }

  /** A movie's release date is only read while it is unknown or still ahead, a past date is certain. */
  private movieReleaseUpdate(item: { releaseDate: Date | null }, schedule: SourceSchedule, now: Date): Date | null {
    if (!schedule.releaseDate) return null;
    if (item.releaseDate && item.releaseDate <= now) return null;

    return schedule.releaseDate;
  }

  private upcomingRelease(releaseDate: Date | null, now: Date): NextEpisode | null {
    return releaseDate && releaseDate > now ? { at: releaseDate, label: NEXT_RELEASE_LABEL } : null;
  }

  private async readSource(mediaType: MediaType, externalId: string): Promise<SourceSchedule> {
    const { key, source } = parseExternalId(externalId);

    try {
      if (source === "TVMAZE") return await fetchTvMazeSchedule(key);
      if (source === "ANILIST") return await fetchAniListSchedule(key);

      const date = await this.lookup.releaseDateOfMovie(key);

      return { episodes: [], releaseDate: date ? new Date(`${date}T00:00:00Z`) : null, totalEpisodes: null };
    } catch (error) {
      this.logger.warn(`Sync of ${mediaType} ${externalId} failed: ${error instanceof Error ? error.message : String(error)}`);
      throw new BadGatewayException("Die Datenbank ist gerade nicht erreichbar");
    }
  }

  private async findItem(userId: string, id: string) {
    const item = await this.prisma.watchItem.findFirst({ where: { id, userId } });

    if (!item) throw new NotFoundException("Watch item not found");

    return item;
  }
}
