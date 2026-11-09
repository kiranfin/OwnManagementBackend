import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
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
