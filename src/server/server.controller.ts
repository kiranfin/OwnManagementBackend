import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CreateServiceDto, DismissDiscoveryDto, TestServiceDto, UpdateServiceDto } from "./dto/server.dto";
import { MonitoredServicesService } from "./monitored-services.service";
import { isOwner, OwnerGuard } from "./owner.guard";
import { ServerDiscoveryService } from "./server-discovery.service";
import { ServerOverview, ServerOverviewService } from "./server-overview.service";

@UseGuards(JwtAuthGuard)
@Controller("server")
export class ServerAccessController {
  constructor(private readonly config: ConfigService) {}

  /** Lets the app decide whether to show the module at all. */
  @Get("access")
  getAccess(@CurrentUser() user: AuthenticatedUser) {
    return { allowed: isOwner(this.config, user) };
  }
}

/** The overview and the monitored backends. The servers themselves are in `ServersController`. */
@UseGuards(JwtAuthGuard, OwnerGuard)
@Controller("server")
export class ServerController {
  constructor(
    private readonly discovery: ServerDiscoveryService,
    private readonly overview: ServerOverviewService,
    private readonly services: MonitoredServicesService
  ) {}

  @Get("overview")
  getOverview(): Promise<ServerOverview> {
    return this.overview.overview();
  }

  @Get("services")
  listServices() {
    return this.services.list();
  }

  @Post("services")
  createService(@Body() dto: CreateServiceDto) {
    return this.services.create(dto);
  }

  /** Checks a URL on the chosen server's agent without saving it, for the add sheet. */
  @Post("services/test")
  @HttpCode(200)
  testService(@Body() dto: TestServiceDto) {
    return this.services.test(dto);
  }

  @Patch("services/:id")
  updateService(@Param("id") id: string, @Body() dto: UpdateServiceDto) {
    return this.services.update(id, dto);
  }

  @Delete("services/:id")
  removeService(@Param("id") id: string) {
    return this.services.remove(id);
  }

  @Post("services/:id/check")
  @HttpCode(200)
  checkService(@Param("id") id: string) {
    return this.services.checkNow(id);
  }

  @Post("discovered/dismiss")
  @HttpCode(200)
  dismiss(@Body() dto: DismissDiscoveryDto) {
    return this.discovery.dismiss(dto.key);
  }
}
