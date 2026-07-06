import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CreateTransitConnectionDto } from "./dto/create-transit-connection.dto";
import { CreateTransitPlaceDto } from "./dto/create-transit-place.dto";
import { TransitActiveQueryDto } from "./dto/transit-active-query.dto";
import { TransitStopSearchQueryDto } from "./dto/transit-stop-search-query.dto";
import { UpdateTransitConnectionDto } from "./dto/update-transit-connection.dto";
import { UpdateTransitPlaceDto } from "./dto/update-transit-place.dto";
import { TransitService } from "./transit.service";

@UseGuards(JwtAuthGuard)
@Controller("transit")
export class TransitController {
  constructor(private readonly transitService: TransitService) {}

  @Get("active")
  getActive(@CurrentUser() user: AuthenticatedUser, @Query() query: TransitActiveQueryDto) {
    return this.transitService.getActive(user.id, query);
  }

  @Get("overview")
  getOverview(@CurrentUser() user: AuthenticatedUser, @Query() query: TransitActiveQueryDto) {
    return this.transitService.getOverview(user.id, query);
  }

  @Get("stops/search")
  searchStops(@Query() query: TransitStopSearchQueryDto) {
    return this.transitService.searchStops(query);
  }

  @Get("places")
  findPlaces(@CurrentUser() user: AuthenticatedUser) {
    return this.transitService.findPlaces(user.id);
  }

  @Post("places")
  createPlace(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTransitPlaceDto) {
    return this.transitService.createPlace(user.id, dto);
  }

  @Patch("places/:id")
  updatePlace(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateTransitPlaceDto) {
    return this.transitService.updatePlace(user.id, id, dto);
  }

  @Delete("places/:id")
  removePlace(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.transitService.removePlace(user.id, id);
  }

  @Post("places/:placeId/connections")
  createConnection(
    @CurrentUser() user: AuthenticatedUser,
    @Param("placeId") placeId: string,
    @Body() dto: CreateTransitConnectionDto
  ) {
    return this.transitService.createConnection(user.id, placeId, dto);
  }

  @Patch("connections/:id")
  updateConnection(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateTransitConnectionDto) {
    return this.transitService.updateConnection(user.id, id, dto);
  }

  @Delete("connections/:id")
  removeConnection(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.transitService.removeConnection(user.id, id);
  }
}
