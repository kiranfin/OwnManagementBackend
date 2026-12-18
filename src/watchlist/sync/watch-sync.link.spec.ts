import { BadRequestException } from "@nestjs/common";
import { MediaType } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { LinkWatchItemDto } from "../dto/link-watch-item.dto";
import { WatchLookupService } from "../lookup/watch-lookup.service";
import { WatchSyncService } from "./watch-sync.service";

const ITEM = {
  coverUrl: null as string | null,
  genres: [] as string[],
  id: "item-1",
  mediaType: MediaType.SERIES as MediaType,
  platform: null as string | null,
  releaseDate: null as Date | null,
  totalEpisodes: null as number | null
};

function setup(item: Partial<typeof ITEM> = {}, details = jest.fn().mockResolvedValue({ genres: ["Drama"], releaseDate: null })) {
  const update = jest.fn().mockResolvedValue({});
  const findFirst = jest.fn().mockResolvedValue({ ...ITEM, ...item });
  const deleteCover = jest.fn().mockResolvedValue({ count: 0 });
  const prisma = { watchCover: { deleteMany: deleteCover }, watchItem: { findFirst, update } } as unknown as PrismaService;
  const service = new WatchSyncService(prisma, { details } as unknown as WatchLookupService);
  const sync = jest.spyOn(service, "sync").mockResolvedValue({} as never);

  return { deleteCover, details, service, sync, update };
}

const dto = (fields: Partial<LinkWatchItemDto> = {}): LinkWatchItemDto => ({ externalId: "TVMAZE:44933", ...fields });

describe("WatchSyncService.link", () => {
  it("fills the entry from the result and syncs, the release date becomes a timestamp", async () => {
    const { service, sync, update } = setup();

    await service.link("user-1", "item-1", dto({ coverUrl: "https://img.example/poster.jpg", genres: ["Krimi", " krimi ", "Drama"], platform: "Netflix", releaseDate: "2020-05-01", totalEpisodes: 12 }));

    expect(update).toHaveBeenCalledWith({
      data: {
        coverUrl: "https://img.example/poster.jpg",
        externalId: "TVMAZE:44933",
        genres: ["Krimi", "Drama"],
        mediaType: MediaType.SERIES,
        platform: "Netflix",
        releaseDate: new Date("2020-05-01"),
        syncedAt: null,
        totalEpisodes: 12
      },
      where: { id: "item-1" }
    });
    expect(sync).toHaveBeenCalledWith("user-1", "item-1", true);
  });

  it("overwrites cover, platform, genres, release date and episode count the entry already has", async () => {
    const { deleteCover, service, update } = setup({ coverUrl: "/watchlist/item-1/cover?v=1", genres: ["Eigenes"], platform: "Disney+", releaseDate: new Date("2019-01-01"), totalEpisodes: 8 });

    await service.link("user-1", "item-1", dto({ coverUrl: "https://img.example/poster.jpg", genres: ["Krimi"], platform: "Netflix", releaseDate: "2020-05-01", totalEpisodes: 12 }));

    expect(update).toHaveBeenCalledWith({
      data: {
        coverUrl: "https://img.example/poster.jpg",
        externalId: "TVMAZE:44933",
        genres: ["Krimi"],
        mediaType: MediaType.SERIES,
        platform: "Netflix",
        releaseDate: new Date("2020-05-01"),
        syncedAt: null,
        totalEpisodes: 12
      },
      where: { id: "item-1" }
    });
    expect(deleteCover).toHaveBeenCalledWith({ where: { watchItemId: "item-1" } });
  });

  it("keeps what the result does not know and the stored cover when the result has none", async () => {
    const { deleteCover, service, update } = setup({ coverUrl: "/watchlist/item-1/cover?v=1", genres: ["Eigenes"], platform: "Disney+", releaseDate: new Date("2019-01-01"), totalEpisodes: 8 }, jest.fn().mockResolvedValue({ genres: [], releaseDate: null }));

    await service.link("user-1", "item-1", dto({ genres: [] }));

    expect(update).toHaveBeenCalledWith({ data: { externalId: "TVMAZE:44933", mediaType: MediaType.SERIES, syncedAt: null }, where: { id: "item-1" } });
    expect(deleteCover).not.toHaveBeenCalled();
  });

  it("switches the entry to the type of the result instead of rejecting it", async () => {
    const { service, update } = setup({ mediaType: MediaType.SERIES });

    await service.link("user-1", "item-1", dto({ externalId: "ANILIST:21", mediaType: MediaType.ANIME }));

    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ externalId: "ANILIST:21", mediaType: MediaType.ANIME }) }));
  });

  it("still rejects a source that does not belong to the type", async () => {
    const { service, update } = setup({ mediaType: MediaType.SERIES });

    await expect(service.link("user-1", "item-1", dto({ externalId: "ANILIST:21" }))).rejects.toBeInstanceOf(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });

  it("reads the genres of a movie when the app sent none", async () => {
    const { details, service, update } = setup({ mediaType: MediaType.MOVIE });

    await service.link("user-1", "item-1", dto({ externalId: "IMDB:tt0111161", mediaType: MediaType.MOVIE }));

    expect(details).toHaveBeenCalledWith("user-1", "IMDB:tt0111161");
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ genres: ["Drama"] }) }));
  });

  it("links anyway when the genre lookup fails", async () => {
    const { service, sync, update } = setup({ mediaType: MediaType.MOVIE }, jest.fn().mockRejectedValue(new Error("Wikidata down")));

    await service.link("user-1", "item-1", dto({ externalId: "IMDB:tt0111161", mediaType: MediaType.MOVIE }));

    expect(update).toHaveBeenCalledWith({ data: { externalId: "IMDB:tt0111161", mediaType: MediaType.MOVIE, syncedAt: null }, where: { id: "item-1" } });
    expect(sync).toHaveBeenCalled();
  });

  it("never writes notes or episodes, so watched episodes and own notes stay", async () => {
    const { service, update } = setup();

    await service.link("user-1", "item-1", dto({ genres: ["Drama"] }));

    const data = update.mock.calls[0][0].data as Record<string, unknown>;
    expect(Object.keys(data)).not.toEqual(expect.arrayContaining(["notes", "progress", "seasons", "status"]));
  });
});
