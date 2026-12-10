import { Body, Controller, Delete, Get, Param, Put, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { BodyService } from "./body.service";
import { DayPipe } from "./day";
import { ActivityDto, ActivityRangeQueryDto, RangeQueryDto, WeightDto, WeightListQueryDto } from "./dto/body.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { StatsService } from "./stats.service";

@UseGuards(JwtAuthGuard)
@Controller("nutrition")
export class BodyController {
  constructor(
    private readonly body: BodyService,
    private readonly stats: StatsService
  ) {}

  @Get("profile")
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.body.getProfile(user.id);
  }

  @Put("profile")
  updateProfile(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.body.updateProfile(user.id, dto);
  }

  @Get("weight")
  listWeight(@CurrentUser() user: AuthenticatedUser, @Query() query: WeightListQueryDto) {
    return this.body.listWeight(user.id, query, query.limit);
  }

  @Put("weight/:day")
  putWeight(@CurrentUser() user: AuthenticatedUser, @Param("day", DayPipe) day: string, @Body() dto: WeightDto) {
    return this.body.putWeight(user.id, day, dto.kg);
  }

  @Delete("weight/:day")
  removeWeight(@CurrentUser() user: AuthenticatedUser, @Param("day", DayPipe) day: string) {
    return this.body.removeWeight(user.id, day);
  }

  @Get("activity")
  listActivity(@CurrentUser() user: AuthenticatedUser, @Query() query: ActivityRangeQueryDto) {
    return this.body.listActivity(user.id, query);
  }

  @Put("activity/:day")
  putActivity(@CurrentUser() user: AuthenticatedUser, @Param("day", DayPipe) day: string, @Body() dto: ActivityDto) {
    return this.body.putActivity(user.id, day, dto);
  }

  @Get("stats")
  getStats(@CurrentUser() user: AuthenticatedUser, @Query() query: RangeQueryDto) {
    return this.stats.getStats(user.id, query.from, query.to);
  }
}
