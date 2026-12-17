import { Body, Controller, Delete, Get, Param, Patch, Put, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { MetricsQueryDto, ReorderServersDto, UpdateServerDto } from "./dto/servers.dto";
import { ServerDiscoveryService } from "./server-discovery.service";
import { ServerMetricsService } from "./server-metrics.service";
import { ServerOverviewService } from "./server-overview.service";
import { ServersService } from "./servers.service";

/** The machines of the signed in user: edit, order, history and what the agent found. */
@UseGuards(JwtAuthGuard)
@Controller("server/servers")
export class ServersController {
  constructor(
    private readonly discovery: ServerDiscoveryService,
    private readonly metrics: ServerMetricsService,
    private readonly overview: ServerOverviewService,
    private readonly servers: ServersService
  ) {}

  // Declared before ":id" so "order" is not taken for an id.
  @Put("order")
  reorder(@CurrentUser() user: AuthenticatedUser, @Body() dto: ReorderServersDto) {
    return this.servers.reorder(user.id, dto.ids);
  }

  @Patch(":id")
  async update(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateServerDto) {
    return this.overview.viewOf(user.id, await this.servers.update(user.id, id, dto));
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.servers.remove(user.id, id);
  }

  @Get(":id/metrics")
  async getMetrics(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Query() query: MetricsQueryDto) {
    await this.servers.get(user.id, id);
    return this.metrics.getMetrics(id, query.range);
  }

  @Get(":id/discovered")
  listDiscovered(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.discovery.list(user.id, id);
  }
}
