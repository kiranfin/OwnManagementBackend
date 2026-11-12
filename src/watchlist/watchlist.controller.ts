import { BadRequestException, Body, Controller, Delete, Get, Header, Param, Patch, Post, Query, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ImportWatchItemsDto } from "./dto/import-watch-items.dto";
import { CreateWatchGenreDto, RemoveWatchGenreQueryDto } from "./dto/watch-genre.dto";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CreateWatchEpisodeDto } from "./dto/create-watch-episode.dto";
import { CreateWatchItemDto } from "./dto/create-watch-item.dto";
import { CreateWatchSeasonDto } from "./dto/create-watch-season.dto";
import { UpdateWatchEpisodeDto } from "./dto/update-watch-episode.dto";
import { UpdateWatchItemDto } from "./dto/update-watch-item.dto";
import { UpdateWatchSeasonDto } from "./dto/update-watch-season.dto";
import { WatchlistService } from "./watchlist.service";

@UseGuards(JwtAuthGuard)
@Controller("watchlist")
export class WatchlistController {
  constructor(private readonly watchlistService: WatchlistService) {}

  @Get()
  findItems(@CurrentUser() user: AuthenticatedUser) {
    return this.watchlistService.findItems(user.id);
  }

  @Post()
  createItem(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateWatchItemDto) {
    return this.watchlistService.createItem(user.id, dto);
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
