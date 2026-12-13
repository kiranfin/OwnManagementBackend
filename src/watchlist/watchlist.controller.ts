import { BadRequestException, Body, Controller, Delete, Get, Header, Param, Patch, Post, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ImportWatchItemsDto } from "./dto/import-watch-items.dto";
import { CreateWatchGenreDto, RemoveWatchGenreQueryDto } from "./dto/watch-genre.dto";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { LinkWatchItemDto } from "./dto/link-watch-item.dto";
import { WatchSyncService } from "./sync/watch-sync.service";
import { CreateWatchEpisodeDto } from "./dto/create-watch-episode.dto";
import { CreateWatchItemDto } from "./dto/create-watch-item.dto";
import { CreateWatchSeasonDto } from "./dto/create-watch-season.dto";
import { UpdateWatchEpisodeDto } from "./dto/update-watch-episode.dto";
import { UpdateWatchItemDto } from "./dto/update-watch-item.dto";
import { UpdateWatchSeasonDto } from "./dto/update-watch-season.dto";
import { WatchLookupDetailsQueryDto, WatchLookupQueryDto } from "./dto/watch-lookup-query.dto";
import { WatchLookupService } from "./lookup/watch-lookup.service";
import { WatchlistService } from "./watchlist.service";

@UseGuards(JwtAuthGuard)
@Controller("watchlist")
export class WatchlistController {
  constructor(
    private readonly watchlistService: WatchlistService,
    private readonly lookupService: WatchLookupService,
    private readonly syncService: WatchSyncService
  ) {}

  @Get()
  findItems(@CurrentUser() user: AuthenticatedUser) {
    return this.watchlistService.findItems(user.id);
  }

  @Post()
  async createItem(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateWatchItemDto) {
    const item = await this.watchlistService.createItem(user.id, dto);

    return item.externalId ? this.syncService.syncCreated(user.id, item.id) : item;
  }

  /** Searches public movie, series and anime databases to fill in a new entry. */
  @Get("lookup")
  lookup(@CurrentUser() user: AuthenticatedUser, @Query() query: WatchLookupQueryDto) {
    return this.lookupService.search(user.id, query);
  }

  /** Genres and release date of a picked search result that has `needsDetails` set. */
  @Get("lookup/details")
  lookupDetails(@CurrentUser() user: AuthenticatedUser, @Query() query: WatchLookupDetailsQueryDto) {
    return this.lookupService.details(user.id, query.id);
  }

  @Get("genres")
  findGenres(@CurrentUser() user: AuthenticatedUser) {
    return this.watchlistService.findGenres(user.id);
  }

  @Post("genres")
  createGenre(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateWatchGenreDto) {
    return this.watchlistService.createGenre(user.id, dto);
  }

  @Delete("genres")
  removeGenre(@CurrentUser() user: AuthenticatedUser, @Query() query: RemoveWatchGenreQueryDto) {
    return this.watchlistService.removeGenre(user.id, query);
  }

  @Post("import")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 20 * 1024 * 1024 } }))
  importItems(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: ImportWatchItemsDto
  ) {
    if (!file) throw new BadRequestException("Es wurde keine Datei hochgeladen");
    return this.watchlistService.importItems(user.id, file, dto);
  }

  @Patch(":id")
  updateItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Body() dto: UpdateWatchItemDto
  ) {
    return this.watchlistService.updateItem(user.id, id, dto);
  }

  @Post(":id/link")
  linkItem(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: LinkWatchItemDto) {
    return this.syncService.link(user.id, id, dto.externalId);
  }

  @Post(":id/sync")
  syncItem(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.syncService.sync(user.id, id);
  }

  @Delete(":id")
  removeItem(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.watchlistService.removeItem(user.id, id);
  }

  @Get(":id/cover")
  @Header("Cache-Control", "private, max-age=31536000, immutable")
  @Header("X-Content-Type-Options", "nosniff")
  async getCover(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    const cover = await this.watchlistService.getCover(user.id, id);
    return new StreamableFile(cover.data, { disposition: "inline", type: cover.mimeType });
  }

  @Post(":id/cover")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 8 * 1024 * 1024 } }))
  setCover(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File | undefined
  ) {
    if (!file) throw new BadRequestException("Es wurde keine Datei hochgeladen");
    return this.watchlistService.setCover(user.id, id, file);
  }

  @Delete(":id/cover")
  removeCover(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.watchlistService.removeCover(user.id, id);
  }

  @Post(":id/seasons")
  createSeason(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Body() dto: CreateWatchSeasonDto
  ) {
    return this.watchlistService.createSeason(user.id, id, dto);
  }

  @Patch("seasons/:id")
  updateSeason(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Body() dto: UpdateWatchSeasonDto
  ) {
    return this.watchlistService.updateSeason(user.id, id, dto);
  }

  @Delete("seasons/:id")
  removeSeason(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.watchlistService.removeSeason(user.id, id);
  }

  @Post("seasons/:id/episodes")
  createEpisode(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Body() dto: CreateWatchEpisodeDto
  ) {
    return this.watchlistService.createEpisode(user.id, id, dto);
  }

  @Patch("episodes/:id")
  updateEpisode(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Body() dto: UpdateWatchEpisodeDto
  ) {
    return this.watchlistService.updateEpisode(user.id, id, dto);
  }

  @Delete("episodes/:id")
  removeEpisode(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.watchlistService.removeEpisode(user.id, id);
  }
}
