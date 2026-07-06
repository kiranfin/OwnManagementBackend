import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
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
      include: this.itemInclude(),
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
      where: { userId }
    });
  }

  createItem(userId: string, dto: CreateWatchItemDto) {
    return this.prisma.watchItem.create({
      data: {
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
      include: this.itemInclude()
    });
  }

  async updateItem(userId: string, id: string, dto: UpdateWatchItemDto) {
    await this.ensureItemExists(userId, id);

    return this.prisma.watchItem.update({
      data: this.toUpdateData(dto),
      include: this.itemInclude(),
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

  private itemInclude() {
    return {
      seasons: {
        include: {
          episodes: {
            orderBy: { episodeNumber: "asc" as const }
          }
        },
        orderBy: { seasonNumber: "asc" as const }
      }
    };
  }

  private toUpdateData(dto: UpdateWatchItemDto): Prisma.WatchItemUpdateInput {
    const data: Prisma.WatchItemUpdateInput = {};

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
