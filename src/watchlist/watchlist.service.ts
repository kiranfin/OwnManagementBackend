import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { assertSourceMatchesType } from "./sync/external-id";
import { watchItemInclude } from "./watch-item-include";
import { ImportWatchItemsDto } from "./dto/import-watch-items.dto";
import { CreateWatchGenreDto, RemoveWatchGenreQueryDto } from "./dto/watch-genre.dto";
import { ParsedWatchItem, parseWatchlistImport, WatchlistImportError } from "./import/watchlist-import.parser";
import { CreateWatchEpisodeDto } from "./dto/create-watch-episode.dto";
import { CreateWatchItemDto } from "./dto/create-watch-item.dto";
import { CreateWatchSeasonDto } from "./dto/create-watch-season.dto";
import { UpdateWatchEpisodeDto } from "./dto/update-watch-episode.dto";
import { UpdateWatchItemDto } from "./dto/update-watch-item.dto";
import { UpdateWatchSeasonDto } from "./dto/update-watch-season.dto";

@Injectable()
export class WatchlistService {
  constructor(private readonly prisma: PrismaService) {}

  findItems(userId: string) {
    return this.prisma.watchItem.findMany({
      include: watchItemInclude,
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
      where: { userId }
    });
  }

  findGenres(userId: string) {
    return this.prisma.watchGenre.findMany({
      orderBy: { name: "asc" },
      select: { id: true, mediaType: true, name: true },
      where: { userId }
    });
  }

  /** Creates a genre for a media type. Creating one that exists (ignoring case) returns the existing one. */
  async createGenre(userId: string, dto: CreateWatchGenreDto) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException("Der Genre Name darf nicht leer sein");

    const existing = await this.prisma.watchGenre.findFirst({
      select: { id: true, mediaType: true, name: true },
      where: { mediaType: dto.mediaType, name: { equals: name, mode: "insensitive" }, userId }
    });
    if (existing) return existing;

    return this.prisma.watchGenre.create({
      data: { mediaType: dto.mediaType, name, userId },
      select: { id: true, mediaType: true, name: true }
    });
  }

  /** Deletes a genre of a media type and removes it from every entry of that type that uses it. */
  async removeGenre(userId: string, query: RemoveWatchGenreQueryDto) {
    const name = query.name.trim();
    const items = await this.prisma.watchItem.findMany({
      select: { genres: true, id: true },
      where: { genres: { isEmpty: false }, mediaType: query.mediaType, userId }
    });
    const affected = items.filter((item) => item.genres.some((genre) => genre.toLowerCase() === name.toLowerCase()));

    await this.prisma.$transaction([
      this.prisma.watchGenre.deleteMany({
        where: { mediaType: query.mediaType, name: { equals: name, mode: "insensitive" }, userId }
      }),
      ...affected.map((item) =>
        this.prisma.watchItem.update({
          data: { genres: item.genres.filter((genre) => genre.toLowerCase() !== name.toLowerCase()) },
          where: { id: item.id }
        })
      )
    ]);

    return { success: true };
  }

  createItem(userId: string, dto: CreateWatchItemDto) {
    if (dto.externalId) assertSourceMatchesType(dto.mediaType, dto.externalId);

    return this.prisma.watchItem.create({
      data: {
        coverUrl: dto.coverUrl,
        externalId: dto.externalId,
        genres: normalizeGenres(dto.genres),
        mediaType: dto.mediaType,
        notes: dto.notes,
        platform: dto.platform,
        progress: dto.progress,
        rating: dto.rating,
        releaseDate: dto.releaseDate,
        status: dto.status,
        title: dto.title,
        totalEpisodes: dto.totalEpisodes,
        userId
      },
      include: watchItemInclude
    });
  }

  /**
   * Imports a Notion export (zip or csv) or a JSON list. Titles that already exist are not created again.
   * Existing entries without genres get the genres from the file, so an earlier import can be completed.
   */
  async importItems(userId: string, file: { buffer: Buffer; originalname: string }, dto: ImportWatchItemsDto) {
    let parsed: ParsedWatchItem[];

    try {
      parsed = parseWatchlistImport(file.buffer, file.originalname);
    } catch (error) {
      if (error instanceof WatchlistImportError) throw new BadRequestException(error.message);
      throw error;
    }

    const defaultType = dto.mediaType ?? "ANIME";
    const existing = await this.prisma.watchItem.findMany({
      select: { coverUrl: true, genres: true, id: true, notes: true, title: true },
      where: { userId }
    });
    const existingByTitle = new Map(existing.map((item) => [item.title.toLowerCase(), item]));

    const toCreate: ParsedWatchItem[] = [];
    const fillUpdates: Prisma.WatchItemUpdateInput[] = [];
    const fillIds: string[] = [];

    for (const item of parsed) {
      const known = existingByTitle.get(item.title.toLowerCase());

      if (!known) {
        toCreate.push(item);
        continue;
      }

      // Fill what the earlier import could not provide, never overwrite what the user has set.
      const fill: Prisma.WatchItemUpdateInput = {};
      if (known.genres.length === 0 && item.genres?.length) {
        fill.genres = item.genres;
        fill.notes = withoutGenreLine(known.notes);
      }
      if (!known.coverUrl && item.coverUrl) fill.coverUrl = item.coverUrl;

      if (Object.keys(fill).length) {
        fillIds.push(known.id);
        fillUpdates.push(fill);
      }
    }

    await this.prisma.$transaction([
      this.prisma.watchItem.createMany({
        data: toCreate.map((item) => ({ ...item, genres: item.genres ?? [], mediaType: item.mediaType ?? defaultType, userId }))
      }),
      ...fillUpdates.map((data, index) => this.prisma.watchItem.update({ data, where: { id: fillIds[index] } }))
    ]);

    return {
      created: toCreate.length,
      skipped: parsed.length - toCreate.length,
      total: parsed.length,
      updated: fillUpdates.length
    };
  }

  async updateItem(userId: string, id: string, dto: UpdateWatchItemDto) {
    await this.ensureItemExists(userId, id);

    // A link or a removed cover replaces an uploaded image.
    if (dto.coverUrl !== undefined) {
      await this.prisma.watchCover.deleteMany({ where: { watchItemId: id } });
    }

    return this.prisma.watchItem.update({
      data: this.toUpdateData(dto),
      include: watchItemInclude,
      where: { id }
    });
  }

  async setCover(userId: string, id: string, file: { buffer: Buffer; mimetype: string }) {
    await this.ensureItemExists(userId, id);

    if (!COVER_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException("Das Cover muss ein Bild sein (JPEG, PNG, WebP oder GIF)");
    }

    // Prisma wants a plain ArrayBuffer backed Uint8Array, not a Node Buffer.
    const data = new Uint8Array(file.buffer);

    await this.prisma.watchCover.upsert({
      create: { data, mimeType: file.mimetype, watchItemId: id },
      update: { data, mimeType: file.mimetype },
      where: { watchItemId: id }
    });

    // The version in the path makes the app load the new image instead of a cached one.
    return this.prisma.watchItem.update({
      data: { coverUrl: `/watchlist/${id}/cover?v=${Date.now()}` },
      include: watchItemInclude,
      where: { id }
    });
  }

  async getCover(userId: string, id: string) {
    const cover = await this.prisma.watchCover.findFirst({
      where: { watchItem: { userId }, watchItemId: id }
    });

    if (!cover) throw new NotFoundException("Cover not found");

    return cover;
  }

  async removeCover(userId: string, id: string) {
    await this.ensureItemExists(userId, id);
    await this.prisma.watchCover.deleteMany({ where: { watchItemId: id } });

    return this.prisma.watchItem.update({
      data: { coverUrl: null },
      include: watchItemInclude,
      where: { id }
    });
  }

  async removeItem(userId: string, id: string) {
    await this.ensureItemExists(userId, id);

    await this.prisma.watchItem.delete({
      where: { id }
    });

    return { success: true };
  }

  async createSeason(userId: string, watchItemId: string, dto: CreateWatchSeasonDto) {
    await this.ensureItemExists(userId, watchItemId);

    return this.prisma.watchSeason.create({
      data: {
        releaseDate: dto.releaseDate,
        seasonNumber: dto.seasonNumber,
        title: dto.title,
        watchItemId
      },
      include: {
        episodes: {
          orderBy: { episodeNumber: "asc" }
        }
      }
    });
  }

  async updateSeason(userId: string, id: string, dto: UpdateWatchSeasonDto) {
    await this.ensureSeasonExists(userId, id);

    return this.prisma.watchSeason.update({
      data: {
        releaseDate: dto.releaseDate,
        seasonNumber: dto.seasonNumber,
        title: dto.title
      },
      include: {
        episodes: {
          orderBy: { episodeNumber: "asc" }
        }
      },
      where: { id }
    });
  }

  async removeSeason(userId: string, id: string) {
    await this.ensureSeasonExists(userId, id);

    await this.prisma.watchSeason.delete({
      where: { id }
    });

    return { success: true };
  }

  async createEpisode(userId: string, seasonId: string, dto: CreateWatchEpisodeDto) {
    await this.ensureSeasonExists(userId, seasonId);

    return this.prisma.watchEpisode.create({
      data: {
        episodeNumber: dto.episodeNumber,
        releaseDate: dto.releaseDate,
        title: dto.title ?? `Episode ${dto.episodeNumber}`,
        watched: dto.watched,
        watchedAt: dto.watched ? new Date() : undefined,
        seasonId
      }
    });
  }

  async updateEpisode(userId: string, id: string, dto: UpdateWatchEpisodeDto) {
    await this.ensureEpisodeExists(userId, id);

    return this.prisma.watchEpisode.update({
      data: {
        episodeNumber: dto.episodeNumber,
        releaseDate: dto.releaseDate,
        title: dto.title,
        watched: dto.watched,
        watchedAt: dto.watched === undefined ? undefined : dto.watched ? new Date() : null
      },
      where: { id }
    });
  }

  async removeEpisode(userId: string, id: string) {
    await this.ensureEpisodeExists(userId, id);

    await this.prisma.watchEpisode.delete({
      where: { id }
    });

    return { success: true };
  }

  private async ensureItemExists(userId: string, id: string) {
    const item = await this.prisma.watchItem.findFirst({
      where: { id, userId }
    });

    if (!item) {
      throw new NotFoundException("Watch item not found");
    }

    return item;
  }

  private async ensureSeasonExists(userId: string, id: string) {
    const season = await this.prisma.watchSeason.findFirst({
      where: {
        id,
        watchItem: { userId }
      }
    });

    if (!season) {
      throw new NotFoundException("Watch season not found");
    }

    return season;
  }

  private async ensureEpisodeExists(userId: string, id: string) {
    const episode = await this.prisma.watchEpisode.findFirst({
      where: {
        id,
        season: {
          watchItem: { userId }
        }
      }
    });

    if (!episode) {
      throw new NotFoundException("Watch episode not found");
    }

    return episode;
  }

  private toUpdateData(dto: UpdateWatchItemDto): Prisma.WatchItemUpdateInput {
    const data: Prisma.WatchItemUpdateInput = {};

    if (dto.autoSync !== undefined) data.autoSync = dto.autoSync;
    if (dto.coverUrl !== undefined) data.coverUrl = dto.coverUrl;
    if (dto.genres !== undefined) data.genres = normalizeGenres(dto.genres);
    if (dto.mediaType !== undefined) data.mediaType = dto.mediaType;
    if (dto.notes !== undefined) data.notes = dto.notes;
    if (dto.platform !== undefined) data.platform = dto.platform;
    if (dto.progress !== undefined) data.progress = dto.progress;
    if (dto.rating !== undefined) data.rating = dto.rating;
    if (dto.releaseDate !== undefined) data.releaseDate = dto.releaseDate;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.totalEpisodes !== undefined) data.totalEpisodes = dto.totalEpisodes;

    return data;
  }
}

const COVER_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Trims genre names, drops empty ones and duplicates (ignoring case). */
function normalizeGenres(genres: string[] | undefined) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const genre of genres ?? []) {
    const name = genre.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    result.push(name);
  }

  return result;
}

/** Older imports wrote the genres into the notes ("Genres: Romance, Drama"). Removes that line. */
function withoutGenreLine(notes: string | null) {
  if (!notes) return notes;
  const remaining = notes
    .split("\n")
    .filter((line) => !line.startsWith("Genres: "))
    .join("\n")
    .trim();
  return remaining || null;
}
