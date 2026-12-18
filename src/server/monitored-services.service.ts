import { BadGatewayException, ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { MonitoredService, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AgentCommandsService } from "./agent-commands.service";
import { AgentIngestService } from "./agent-ingest.service";
import { agentStateOf, needsNewerAgent } from "./agent-state";
import { checkPayload } from "./agent-payload";
import { CheckOptions, optionsOf, pickOptions, withDefaults } from "./check-options";
import { validateTarget } from "./check-target";
import { BulkServicesDto, CreateServiceDto, TestServiceDto, UpdateServiceDto } from "./dto/server.dto";
import { HealthResultDto } from "./dto/agent.dto";
import { ServerChanges } from "./server-changes";
import { loadPlayerHistory } from "./players-history";
import { AgentFacts, failingSince, reasonOf, statusOf, warningOf } from "./service-status";
import { VIEW_CHECKS, ServiceView, loadRecentChecks, loadUptime } from "./service-views";
import { CheckDetails, CheckKind, HealthCheckResult, ServiceExpect, ServiceSource } from "./server.types";

const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_CHECKS_MS = 7 * DAY_MS;
const KEEP_SAMPLES_MS = 7 * DAY_MS;
const KEEP_UPTIME_DAYS_MS = 35 * DAY_MS;

/** The backends a user watches, found through the user's servers. Their checks run on the agent of the server they belong to. */
@Injectable()
export class MonitoredServicesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MonitoredServicesService.name);
  private pruneTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly changes: ServerChanges,
    private readonly commands: AgentCommandsService,
    private readonly ingest: AgentIngestService,
    private readonly prisma: PrismaService
  ) {}

  onModuleInit() {
    this.pruneTimer = setInterval(() => void this.prune(), PRUNE_INTERVAL_MS);
    this.pruneTimer.unref();
  }

  onModuleDestroy() {
    if (this.pruneTimer) clearInterval(this.pruneTimer);
  }

  async list(userId: string): Promise<ServiceView[]> {
    const services = await this.prisma.monitoredService.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      where: { server: { userId } }
    });
    return this.toViews(services);
  }

  async get(userId: string, id: string): Promise<ServiceView> {
    const [view] = await this.toViews([await this.ensureExists(userId, id)]);
    return view;
  }

  async create(userId: string, dto: CreateServiceDto) {
    await this.requireServer(userId, dto.serverId);
    const target = validateTarget(dto.kind, dto.target);

    const last = await this.prisma.monitoredService.findFirst({ orderBy: { sortOrder: "desc" }, where: { server: { userId } } });
    const service = await this.prisma.monitoredService.create({
      data: {
        expect: dto.expect ?? "2xx",
        kind: dto.kind,
        name: dto.name.trim(),
        options: jsonOptions(pickOptions(dto.kind, dto.options)),
        serverId: dto.serverId,
        sortOrder: (last?.sortOrder ?? 0) + 1,
        source: dto.source ?? "manual",
        target,
        timeoutMs: dto.timeoutMs ?? 5000
      }
    });

    this.checkInBackground(userId, [service]);
    this.changes.notify(userId);
    return this.get(userId, service.id);
  }

  /**
   * Adds the backends picked after connecting a server, in one go. A target the server already monitors is skipped, so
   * choosing the same entry twice does not double it. The first checks run at once in the background (`checkInBackground`):
   * they can take as long as the agent needs and never hold the answer back, the result arrives over the live push.
   */
  async createMany(userId: string, dto: BulkServicesDto): Promise<ServiceView[]> {
    await this.requireServer(userId, dto.serverId);

    const items = dto.items.map((item) => ({ ...item, target: validateTarget(item.kind, item.target) }));
    const known = new Set((await this.knownTargets(dto.serverId)).map(targetKey));
    const fresh = items.filter((item, index) => !known.has(targetKey(item)) && items.findIndex((other) => targetKey(other) === targetKey(item)) === index);
    const last = await this.prisma.monitoredService.findFirst({ orderBy: { sortOrder: "desc" }, where: { server: { userId } } });

    const created = await this.prisma.$transaction(
      fresh.map((item, index) =>
        this.prisma.monitoredService.create({
          data: { kind: item.kind, name: item.name.trim(), serverId: dto.serverId, sortOrder: (last?.sortOrder ?? 0) + index + 1, source: "discovered", target: item.target }
        })
      )
    );

    this.checkInBackground(userId, created);
    this.changes.notify(userId);
    return this.toViews(created);
  }

  async update(userId: string, id: string, dto: UpdateServiceDto) {
    const existing = await this.ensureExists(userId, id);
    if (dto.serverId) await this.requireServer(userId, dto.serverId);

    const kind = existing.kind as CheckKind;
    const service = await this.prisma.monitoredService.update({
      data: {
        enabled: dto.enabled,
        expect: dto.expect,
        name: dto.name?.trim(),
        options: dto.options && jsonOptions(pickOptions(kind, { ...optionsOf(existing.options), ...dto.options })),
        serverId: dto.serverId,
        target: dto.target && validateTarget(kind, dto.target),
        timeoutMs: dto.timeoutMs
      },
      where: { id }
    });

    if (service.enabled && (dto.target || dto.options || dto.expect || dto.timeoutMs || dto.enabled || dto.serverId)) {
      this.checkInBackground(userId, [service]);
    }
    this.changes.notify(userId);
    return this.get(userId, id);
  }

  async remove(userId: string, id: string) {
    await this.ensureExists(userId, id);
    await this.prisma.monitoredService.delete({ where: { id } });
    this.changes.notify(userId);
    return { success: true as const };
  }

  /** Asks the agent to check now and waits for it (504 when the agent does not answer). */
  async checkNow(userId: string, id: string) {
    await this.runCheck(userId, await this.ensureExists(userId, id));
    this.changes.notify(userId);
    return this.get(userId, id);
  }

  /** Runs a check on the agent of `dto.serverId` for the add sheet, without saving anything. */
  async test(userId: string, dto: TestServiceDto): Promise<HealthCheckResult> {
    const server = await this.requireServer(userId, dto.serverId);
    this.requireCurrentAgent(server, dto.kind);

    const target = validateTarget(dto.kind, dto.target);
    const result = await this.commands.request(server, {
      ...checkPayload({ expect: dto.expect ?? "2xx", kind: dto.kind, options: pickOptions(dto.kind, dto.options), target, timeoutMs: dto.timeoutMs ?? 5000 }),
      type: "test"
    });

    return this.completeResult(server.name, result);
  }

  /** What is monitored on one server, so the scan does not offer it again. The caller has checked the server is the user's. */
  async knownTargets(serverId: string): Promise<{ kind: CheckKind; target: string }[]> {
    const services = await this.prisma.monitoredService.findMany({ select: { kind: true, target: true }, where: { serverId } });
    return services.map((service) => ({ kind: service.kind as CheckKind, target: service.target }));
  }

  private async runCheck(userId: string, service: MonitoredService) {
    const server = await this.requireServer(userId, service.serverId);
    this.requireCurrentAgent(server, service.kind as CheckKind);

    const result = this.completeResult(
      server.name,
      await this.commands.request(server, {
        ...checkPayload({
          expect: service.expect as ServiceExpect,
          kind: service.kind as CheckKind,
          options: optionsOf(service.options),
          target: service.target,
          timeoutMs: service.timeoutMs
        }),
        serviceId: service.id,
        type: "check"
      })
    );

    await this.ingest.recordChecks([server.id], [{ ...result, checkedAt: new Date().toISOString(), serviceId: service.id }]);
  }

  /**
   * The first check of new or changed backends, started after the answer is on its way. Minecraft, systemd and Docker
   * checks run on the agent too and can take its whole `COMMAND_TIMEOUT_MS`, which the app does not wait for. When the
   * checks are done, `notify` makes the live push send the new state. A failure is logged, never thrown into a request.
   */
  private checkInBackground(userId: string, services: MonitoredService[]) {
    void Promise.all(services.map((service) => this.checkWhenAgentIsThere(userId, service)))
      .then(() => this.changes.notify(userId))
      .catch((error: unknown) => this.logger.warn(`Background check failed: ${error instanceof Error ? error.message : String(error)}`));
  }

  /** A fresh entry should not stay grey for a minute, but a missing agent must not block saving it. */
  private async checkWhenAgentIsThere(userId: string, service: MonitoredService) {
    const server = await this.prisma.server.findUnique({ select: { lastSeenAt: true }, where: { id: service.serverId } });
    if (agentStateOf(server?.lastSeenAt ?? null) !== "online") return;

    try {
      await this.runCheck(userId, service);
    } catch (error) {
      this.logger.warn(`First check of ${service.name} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private completeResult(serverName: string, result: HealthResultDto | null): HealthCheckResult {
    if (!result) throw new BadGatewayException(`Der Agent auf ${serverName} hat keine Prüfung geliefert`);

    return {
      bodyPreview: result.bodyPreview ?? null,
      details: result.details ?? null,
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

  private async requireServer(userId: string, id: string) {
    const server = await this.prisma.server.findFirst({ select: { agentId: true, agentVersion: true, id: true, name: true }, where: { id, userId } });
    if (!server) throw new NotFoundException("Server nicht gefunden");
    return server;
  }

  /** Agents before 1.4.0 only know web addresses: asking them for another kind would end in a timeout. */
  private requireCurrentAgent(server: { agentVersion: string | null; name: string }, kind: CheckKind) {
    if (needsNewerAgent(kind, server.agentVersion)) {
      throw new ConflictException(`Agent zu alt: der Agent auf ${server.name} kann diese Art noch nicht prüfen. Installiere ihn neu.`);
    }
  }

  private async ensureExists(userId: string, id: string) {
    const service = await this.prisma.monitoredService.findFirst({ where: { id, server: { userId } } });
    if (!service) throw new NotFoundException("Backend nicht gefunden");
    return service;
  }

  private async toViews(services: MonitoredService[]): Promise<ServiceView[]> {
    if (!services.length) return [];

    const ids = services.map((service) => service.id);
    const serverIds = [...new Set(services.map((service) => service.serverId))];
    const trackedPlayers = services.filter((service) => service.kind === "minecraft" && optionsOf(service.options).trackPlayers !== false).map((service) => service.id);
    const [uptime, recentRows, servers, players] = await Promise.all([
      loadUptime(this.prisma, ids),
      loadRecentChecks(this.prisma, ids),
      this.prisma.server.findMany({ select: { agentVersion: true, id: true, lastSeenAt: true }, where: { id: { in: serverIds } } }),
      loadPlayerHistory(this.prisma, trackedPlayers)
    ]);
    const agents = new Map<string, AgentFacts>(servers.map((server) => [server.id, { online: agentStateOf(server.lastSeenAt) === "online", version: server.agentVersion }]));

    return services.map((service, index) => {
      const recent = recentRows[index];
      const latest = recent[0] ?? null;
      const agent = agents.get(service.serverId) ?? { online: false, version: null };
      const kind = service.kind as CheckKind;
      const status = statusOf(service, recent, agent);

      return {
        avgLatency24h: uptime.avgLatency24h(service.id),
        details: (latest?.details as CheckDetails | null) ?? null,
        enabled: service.enabled,
        expect: service.expect as ServiceExpect,
        failingSince: failingSince(recent),
        id: service.id,
        kind,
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
        options: withDefaults(kind, optionsOf(service.options)),
        players24h: players.get(service.id) ?? null,
        reason: reasonOf(status, recent, agent, service.kind),
        recent: recent
          .slice(0, VIEW_CHECKS)
          .reverse()
          .map((check) => ({
            checkedAt: check.checkedAt.toISOString(),
            latencyMs: check.latencyMs,
            state: check.ok ? (check.slow ? "slow" : "ok") : "fail"
          })),
        serverId: service.serverId,
        source: service.source as ServiceSource,
        status,
        target: service.target,
        timeoutMs: service.timeoutMs,
        uptime24h: uptime.uptime24h(service.id),
        uptime7d: uptime.uptime7d(service.id),
        warning: warningOf(service, recent)
      };
    });
  }
}

/** The options as the JSON column wants them: `DbNull` clears it. */
function jsonOptions(options: CheckOptions | null) {
  return options ? (options as Prisma.InputJsonObject) : Prisma.DbNull;
}

function targetKey(entry: { kind: CheckKind; target: string }) {
  return `${entry.kind}|${entry.target}`;
}
