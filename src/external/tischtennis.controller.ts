import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { ClubParams, ClubSearchQueryDto, ScheduleQueryDto } from "./dto/external.params";
import { ExternalBackend, ExternalBackendClient } from "./external-backend.client";

/** The routes of the MyTTR Tracker backend the app uses, under `/api/tischtennis`. */
@UseGuards(JwtAuthGuard)
@Controller("tischtennis")
export class TischtennisController {
  constructor(
    private readonly configService: ConfigService,
    private readonly client: ExternalBackendClient
  ) {}

  @Get("clubs/:organization/:clubNumber/schedule")
  schedule(@Param() { organization, clubNumber }: ClubParams, @Query() { season }: ScheduleQueryDto) {
    return this.client.get(this.backend(), `/api/clubs/${organization}/${clubNumber}/schedule?season=${encodeURIComponent(season)}`);
  }

  @Get("clubs/:organization/:clubNumber/teams")
  teams(@Param() { organization, clubNumber }: ClubParams) {
    return this.client.get(this.backend(), `/api/clubs/${organization}/${clubNumber}/teams`);
  }

  @Get("search/clubs")
  searchClubs(@Query() { q, page, pagesize }: ClubSearchQueryDto) {
    return this.client.get(this.backend(), `/api/search/clubs?q=${encodeURIComponent(q)}&page=${page}&pagesize=${pagesize}`);
  }

  private backend(): ExternalBackend {
    return { label: "Tischtennis", url: this.configService.get<string>("TT_API_URL") };
  }
}
