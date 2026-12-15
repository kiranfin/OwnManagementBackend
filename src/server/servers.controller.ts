import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CreateServerDto, MetricsQueryDto, ReorderServersDto, UpdateServerDto } from "./dto/servers.dto";
import { OwnerGuard } from "./owner.guard";
import { ServerDiscoveryService } from "./server-discovery.service";
import { ServerMetricsService } from "./server-metrics.service";
import { ServerOverviewService } from "./server-overview.service";
import { ServersService } from "./servers.service";

/** The machines the owner monitors: add, edit, order, agent token, history and what the agent found. */
@UseGuards(JwtAuthGuard, OwnerGuard)
@Controller("server/servers")
export class ServersController {
  constructor(
    private readonly discovery: ServerDiscoveryService,
    private readonly metrics: ServerMetricsService,
    private readonly overview: ServerOverviewService,
    private readonly servers: ServersService
  ) {}

  /** The token and install command are in this answer only. */
  @Post()
  async create(@Body() dto: CreateServerDto) {
    const { server, ...setup } = await this.servers.create(dto);
    return { ...setup, server: await this.overview.viewOf(server) };
  }

  // Declared before ":id" so "order" is not taken for an id.
  @Put("order")
  reorder(@Body() dto: ReorderServersDto) {
    return this.servers.reorder(dto.ids);
  }

  @Patch(":id")
  async update(@Param("id") id: string, @Body() dto: UpdateServerDto) {
    return this.overview.viewOf(await this.servers.update(id, dto));
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.servers.remove(id);
  }

  @Post(":id/token")
  @HttpCode(200)
  rotateToken(@Param("id") id: string) {
    return this.servers.rotateToken(id);
  }

  @Get(":id/metrics")
  async getMetrics(@Param("id") id: string, @Query() query: MetricsQueryDto) {
    await this.servers.get(id);
    return this.metrics.getMetrics(id, query.range);
  }

  @Get(":id/discovered")
  listDiscovered(@Param("id") id: string) {
    return this.discovery.list(id);
  }
}
