import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { DiscoveryService } from "./discovery.service";
import { CreateServiceDto, DismissDiscoveryDto, MetricsQueryDto, TestServiceDto, UpdateServiceDto } from "./dto/server.dto";
import { HetznerService } from "./hetzner.service";
import { MonitoredServicesService } from "./monitored-services.service";
import { isOwner, OwnerGuard } from "./owner.guard";
import { ServerOverview } from "./server.types";
import { SystemStatsService } from "./system-stats.service";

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

@UseGuards(JwtAuthGuard, OwnerGuard)
@Controller("server")
export class ServerController {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly hetzner: HetznerService,
    private readonly services: MonitoredServicesService,
    private readonly system: SystemStatsService
  ) {}

  @Get("overview")
  async getOverview(): Promise<ServerOverview> {
    const configured = this.hetzner.isConfigured();
    const [server, system] = await Promise.all([
      configured
        ? this.hetzner.getServer().then(
            (value) => ({ error: null, value }),
            (error: unknown) => ({ error: error instanceof Error ? error.message : String(error), value: null })
          )
        : Promise.resolve({ error: null, value: null }),
      this.system.getStats()
    ]);

    return {
      hetznerConfigured: configured,
      hetznerError: server.error,
      server: server.value,
      system,
      updatedAt: new Date().toISOString()
    };
  }

  @Get("metrics")
  getMetrics(@Query() query: MetricsQueryDto) {
    return this.hetzner.getMetrics(query.type, query.range);
  }

  @Get("services")
  listServices() {
    return this.services.list();
  }

  @Post("services")
  createService(@Body() dto: CreateServiceDto) {
    return this.services.create(dto);
  }

  /** Checks a URL without saving it, for the add sheet. */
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

  @Get("discovered")
  async listDiscovered() {
    return this.discovery.discover(await this.services.knownUrls());
  }

  @Post("discovered/dismiss")
  @HttpCode(200)
  async dismiss(@Body() dto: DismissDiscoveryDto) {
    await this.discovery.dismiss(dto.key);
    return { success: true as const };
  }
}
