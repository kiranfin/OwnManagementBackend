import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { BulkServicesDto, CreateServiceDto, DismissDiscoveryDto, TestServiceDto, UpdateServiceDto } from "./dto/server.dto";
import { MonitoredServicesService } from "./monitored-services.service";
import { ServerDiscoveryService } from "./server-discovery.service";
import { ServerOverview, ServerOverviewService } from "./server-overview.service";

/** The overview and the monitored backends of the signed in user. The servers themselves are in `ServersController`. */
@UseGuards(JwtAuthGuard)
@Controller("server")
export class ServerController {
  constructor(
    private readonly discovery: ServerDiscoveryService,
    private readonly overview: ServerOverviewService,
    private readonly services: MonitoredServicesService
  ) {}

  @Get("overview")
  getOverview(@CurrentUser() user: AuthenticatedUser): Promise<ServerOverview> {
    return this.overview.overview(user.id);
  }

  @Get("services")
  listServices(@CurrentUser() user: AuthenticatedUser) {
    return this.services.list(user.id);
  }

  @Post("services")
  createService(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateServiceDto) {
    return this.services.create(user.id, dto);
  }

  @Post("services/bulk")
  createServices(@CurrentUser() user: AuthenticatedUser, @Body() dto: BulkServicesDto) {
    return this.services.createMany(user.id, dto);
  }

  /** Checks a URL on the chosen server's agent without saving it, for the add sheet. */
  @Post("services/test")
  @HttpCode(200)
  testService(@CurrentUser() user: AuthenticatedUser, @Body() dto: TestServiceDto) {
    return this.services.test(user.id, dto);
  }

  @Patch("services/:id")
  updateService(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateServiceDto) {
    return this.services.update(user.id, id, dto);
  }

  @Delete("services/:id")
  removeService(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.services.remove(user.id, id);
  }

  @Post("services/:id/check")
  @HttpCode(200)
  checkService(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.services.checkNow(user.id, id);
  }

  @Post("discovered/dismiss")
  @HttpCode(200)
  dismiss(@CurrentUser() user: AuthenticatedUser, @Body() dto: DismissDiscoveryDto) {
    return this.discovery.dismiss(user.id, dto.key);
  }
}
