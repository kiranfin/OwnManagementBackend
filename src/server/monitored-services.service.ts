import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MonitoredService } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AgentCommandsService } from "./agent-commands.service";
import { AgentIngestService } from "./agent-ingest.service";
import { agentStateOf } from "./agent-state";
import { CreateServiceDto, TestServiceDto, UpdateServiceDto } from "./dto/server.dto";
import { HealthResultDto } from "./dto/agent.dto";
import { failingSince, reasonOf, statusOf } from "./service-status";
import { ServiceView, loadRecentChecks, loadUptime } from "./service-views";
import { HealthCheckResult, ServiceExpect, ServiceSource } from "./server.types";

const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_CHECKS_MS = 7 * DAY_MS;
const KEEP_SAMPLES_MS = 7 * DAY_MS;
const KEEP_UPTIME_DAYS_MS = 35 * DAY_MS;
const DEFAULT_API_PORT = 4002;

/** The backends the owner watches. Their checks run on the agent of the server they belong to. */
@Injectable()
export class MonitoredServicesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MonitoredServicesService.name);
  private pruneTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly commands: AgentCommandsService,
    private readonly config: ConfigService,
    private readonly ingest: AgentIngestService,
    private readonly prisma: PrismaService
  ) {}

  async onModuleInit() {
    try {
      await this.ensureSelf();
    } catch (error) {
      // Do not block the whole backend when the migration is missing, only the server module is affected.
      this.logger.warn(`Server module not ready (migration applied?): ${error instanceof Error ? error.message : String(error)}`);
    }

    this.pruneTimer = setInterval(() => void this.prune(), PRUNE_INTERVAL_MS);
    this.pruneTimer.unref();
  }

  onModuleDestroy() {
    if (this.pruneTimer) clearInterval(this.pruneTimer);
  }

  async list(): Promise<ServiceView[]> {
    const services = await this.prisma.monitoredService.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
    return this.toViews(services);
  }

  async get(id: string): Promise<ServiceView> {
    const [view] = await this.toViews([await this.ensureExists(id)]);
    return view;
  }

  async create(dto: CreateServiceDto) {
    await this.requireServer(dto.serverId);

    const last = await this.prisma.monitoredService.findFirst({ orderBy: { sortOrder: "desc" } });
    const service = await this.prisma.monitoredService.create({
      data: {
        expect: dto.expect ?? "2xx",
        healthUrl: dto.healthUrl,
        name: dto.name.trim(),
        serverId: dto.serverId,
        sortOrder: (last?.sortOrder ?? 0) + 1,
        source: dto.source ?? "manual",
        timeoutMs: dto.timeoutMs ?? 5000
      }
    });

    await this.checkWhenAgentIsThere(service);
    return this.get(service.id);
  }

  async update(id: string, dto: UpdateServiceDto) {
    await this.ensureExists(id);
    if (dto.serverId) await this.requireServer(dto.serverId);

    const service = await this.prisma.monitoredService.update({
      data: {
        enabled: dto.enabled,
        expect: dto.expect,
        healthUrl: dto.healthUrl,
        name: dto.name?.trim(),
        serverId: dto.serverId,
        timeoutMs: dto.timeoutMs
      },
      where: { id }
    });

    if (service.enabled && (dto.healthUrl || dto.expect || dto.timeoutMs || dto.enabled || dto.serverId)) {
      await this.checkWhenAgentIsThere(service);
    }
    return this.get(id);
  }

  async remove(id: string) {
    const service = await this.ensureExists(id);

    if (service.source === "self") {
      throw new BadRequestException("Das eigene Backend kann nicht entfernt werden, nur pausiert");
    }

    await this.prisma.monitoredService.delete({ where: { id } });
    return { success: true as const };
  }

  /** Asks the agent to check now and waits for it (504 when the agent does not answer). */
  async checkNow(id: string) {
    await this.runCheck(await this.ensureExists(id));
    return this.get(id);
  }

  /** Runs a check on the agent of `dto.serverId` for the add sheet, without saving anything. */
  async test(dto: TestServiceDto): Promise<HealthCheckResult> {
    const server = await this.requireServer(dto.serverId);
    const result = await this.commands.request(server, {
      expect: dto.expect ?? "2xx",
      healthUrl: dto.healthUrl,
      timeoutMs: dto.timeoutMs ?? 5000,
      type: "test"
    });

    return this.completeResult(server.name, result);
  }

  /** Ports of the local URLs of one server, so the scan does not offer what is monitored already. */
  async knownUrls(serverId: string) {
    return (await this.prisma.monitoredService.findMany({ select: { healthUrl: true }, where: { serverId } })).map((service) => service.healthUrl);
  }

  private async runCheck(service: MonitoredService) {
    const server = await this.requireServer(service.serverId);
    const result = this.completeResult(
      server.name,
      await this.commands.request(server, {
        expect: service.expect as ServiceExpect,
        healthUrl: service.healthUrl,
        serviceId: service.id,
        timeoutMs: service.timeoutMs,
        type: "check"
      })
    );

    await this.ingest.recordChecks(server.id, [{ ...result, checkedAt: new Date().toISOString(), serviceId: service.id }]);
  }

  /** A fresh entry should not stay grey for a minute, but a missing agent must not block saving it. */
  private async checkWhenAgentIsThere(service: MonitoredService) {
    const server = await this.prisma.server.findUnique({ select: { lastSeenAt: true }, where: { id: service.serverId } });
    if (agentStateOf(server?.lastSeenAt ?? null) !== "online") return;

    try {
      await this.runCheck(service);
    } catch (error) {
      this.logger.warn(`First check of ${service.name} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private completeResult(serverName: string, result: HealthResultDto | null): HealthCheckResult {
    if (!result) throw new BadGatewayException(`Der Agent auf ${serverName} hat keine Prüfung geliefert`);

    return {
      bodyPreview: result.bodyPreview ?? null,
      error: result.error ?? null,
      latencyMs: result.latencyMs ?? null,
      ok: result.ok,
      processRunning: result.processRunning ?? null,
      reason: result.reason ?? null,
      slow: result.slow,
      statusCode: result.statusCode ?? null
    };
  }

  private async prune() {
    const now = Date.now();

    try {
      await this.prisma.$transaction([
        this.prisma.serviceCheck.deleteMany({ where: { checkedAt: { lt: new Date(now - KEEP_CHECKS_MS) } } }),
        this.prisma.serverSample.deleteMany({ where: { at: { lt: new Date(now - KEEP_SAMPLES_MS) } } }),
        this.prisma.serviceUptimeDay.deleteMany({ where: { day: { lt: new Date(now - KEEP_UPTIME_DAYS_MS) } } })
      ]);
    } catch (error) {
      this.logger.warn(`Pruning server history failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * The OwnManagement backend monitors itself from the first start on, through the agent on its own machine. That
   * agent runs on the host, so it reaches the backend on the published port (API_PORT), not the container's port.
   */
  private async ensureSelf() {
    if (await this.prisma.monitoredService.findFirst({ where: { source: "self" } })) return;

    const first = await this.prisma.server.findFirst({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
    if (!first) return;

    const port = this.config.get<number>("API_PORT", DEFAULT_API_PORT);
    await this.prisma.monitoredService.create({
      data: { healthUrl: `http://127.0.0.1:${port}/api/health`, name: "OwnManagement", serverId: first.id, sortOrder: 0, source: "self" }
    });
  }

  private async requireServer(id: string) {
    const server = await this.prisma.server.findUnique({ select: { id: true, name: true }, where: { id } });
    if (!server) throw new NotFoundException("Server nicht gefunden");
    return server;
  }

  private async ensureExists(id: string) {
    const service = await this.prisma.monitoredService.findUnique({ where: { id } });
    if (!service) throw new NotFoundException("Backend nicht gefunden");
    return service;
  }

  private async toViews(services: MonitoredService[]): Promise<ServiceView[]> {
    if (!services.length) return [];

    const ids = services.map((service) => service.id);
    const serverIds = [...new Set(services.map((service) => service.serverId))];
    const [uptime, recentRows, servers] = await Promise.all([
      loadUptime(this.prisma, ids),
      loadRecentChecks(this.prisma, ids),
      this.prisma.server.findMany({ select: { id: true, lastSeenAt: true }, where: { id: { in: serverIds } } })
    ]);
    const agentOnline = new Map(servers.map((server) => [server.id, agentStateOf(server.lastSeenAt) === "online"]));

    return services.map((service, index) => {
      const recent = recentRows[index];
      const latest = recent[0] ?? null;
      const online = agentOnline.get(service.serverId) ?? false;
      const status = statusOf(service, recent, online);

      return {
        avgLatency24h: uptime.avgLatency24h(service.id),
        enabled: service.enabled,
        expect: service.expect as ServiceExpect,
        failingSince: failingSince(recent),
        healthUrl: service.healthUrl,
        id: service.id,
        lastCheck: latest
          ? {
              checkedAt: latest.checkedAt.toISOString(),
              error: latest.error,
              latencyMs: latest.latencyMs,
              ok: latest.ok,
              processRunning: latest.processRunning,
              statusCode: latest.statusCode
            }
          : null,
        lastOkAt: uptime.lastOkAt(service.id),
        name: service.name,
        reason: reasonOf(status, recent, online),
        recent: [...recent].reverse().map((check) => ({
          checkedAt: check.checkedAt.toISOString(),
          latencyMs: check.latencyMs,
          state: check.ok ? (check.slow ? "slow" : "ok") : "fail"
        })),
        serverId: service.serverId,
        source: service.source as ServiceSource,
        status,
        timeoutMs: service.timeoutMs,
        uptime24h: uptime.uptime24h(service.id),
        uptime7d: uptime.uptime7d(service.id)
      };
    });
  }
}
