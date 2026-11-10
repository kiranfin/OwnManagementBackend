import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MonitoredService, ServiceCheck } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { DiscoveryService } from "./discovery.service";
import { CreateServiceDto, TestServiceDto, UpdateServiceDto } from "./dto/server.dto";
import { runHealthCheck } from "./health-check";
import { listeningPorts } from "./proc-net";
import { HealthCheckResult, ServiceExpect, ServiceReason, ServiceSource, ServiceStatus } from "./server.types";

const CHECK_INTERVAL_MS = 60 * 1000;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const KEEP_CHECKS_MS = 7 * 24 * 60 * 60 * 1000;
/** Recent checks sent to the app: 30 for the strip in the list, 40 for the chart in the detail sheet. */
const RECENT_CHECKS = 40;
/** A service counts as offline only after this many failed checks in a row, so one hiccup does not flip it. */
const FAILS_FOR_OFFLINE = 2;

export type ServiceView = {
  id: string;
  name: string;
  healthUrl: string;
  expect: ServiceExpect;
  timeoutMs: number;
  enabled: boolean;
  source: ServiceSource;
  status: ServiceStatus;
  reason: ServiceReason | null;
  lastCheck: {
    checkedAt: string;
    ok: boolean;
    statusCode: number | null;
    latencyMs: number | null;
    error: string | null;
    processRunning: boolean | null;
  } | null;
  lastOkAt: string | null;
  /** Start of the current outage, null while online. */
  failingSince: string | null;
  uptime24h: number | null;
  uptime7d: number | null;
  avgLatency24h: number | null;
  /** Oldest first. */
  recent: { checkedAt: string; state: "ok" | "slow" | "fail"; latencyMs: number | null }[];
};

@Injectable()
export class MonitoredServicesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MonitoredServicesService.name);
  private checkTimer: NodeJS.Timeout | null = null;
  private pruneTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly discovery: DiscoveryService,
    private readonly prisma: PrismaService
  ) {}

  async onModuleInit() {
    try {
      await this.ensureSelf();
    } catch (error) {
      // Do not block the whole backend when the migration is missing, only the server module is affected.
      this.logger.warn(`Server module not ready (migration applied?): ${error instanceof Error ? error.message : String(error)}`);
    }

    this.checkTimer = setInterval(() => void this.checkAll(), CHECK_INTERVAL_MS);
    this.pruneTimer = setInterval(() => void this.prune(), PRUNE_INTERVAL_MS);
    this.checkTimer.unref();
    this.pruneTimer.unref();

    // First round shortly after start, when this backend itself already listens.
    setTimeout(() => void this.checkAll(), 5000).unref();
  }

  onModuleDestroy() {
    if (this.checkTimer) clearInterval(this.checkTimer);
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
    const last = await this.prisma.monitoredService.findFirst({ orderBy: { sortOrder: "desc" } });
    const service = await this.prisma.monitoredService.create({
      data: {
        expect: dto.expect ?? "2xx",
        healthUrl: dto.healthUrl,
        name: dto.name.trim(),
        sortOrder: (last?.sortOrder ?? 0) + 1,
        source: dto.source ?? "manual",
        timeoutMs: dto.timeoutMs ?? 5000
      }
    });

    this.discovery.invalidate();
    await this.checkOne(service);
    return this.get(service.id);
  }

  async update(id: string, dto: UpdateServiceDto) {
    await this.ensureExists(id);
    const service = await this.prisma.monitoredService.update({
      data: {
        enabled: dto.enabled,
        expect: dto.expect,
        healthUrl: dto.healthUrl,
        name: dto.name?.trim(),
        timeoutMs: dto.timeoutMs
      },
      where: { id }
    });

    this.discovery.invalidate();
    if (service.enabled && (dto.healthUrl || dto.expect || dto.timeoutMs || dto.enabled)) {
      await this.checkOne(service);
    }
    return this.get(id);
  }

  async remove(id: string) {
    const service = await this.ensureExists(id);

    if (service.source === "self") {
      throw new BadRequestException("Das eigene Backend kann nicht entfernt werden, nur pausiert");
    }

    await this.prisma.monitoredService.delete({ where: { id } });
    this.discovery.invalidate();
    return { success: true as const };
  }

  async checkNow(id: string) {
    await this.checkOne(await this.ensureExists(id));
    return this.get(id);
  }

  /** Runs a check for the add sheet without saving anything. */
  test(dto: TestServiceDto): Promise<HealthCheckResult> {
    return runHealthCheck({ expect: dto.expect ?? "2xx", healthUrl: dto.healthUrl, timeoutMs: dto.timeoutMs ?? 5000 });
  }

  async knownUrls() {
    return (await this.prisma.monitoredService.findMany({ select: { healthUrl: true } })).map((service) => service.healthUrl);
  }

  private async checkAll() {
    if (this.running) return;
    this.running = true;

    try {
      const services = await this.prisma.monitoredService.findMany({ where: { enabled: true } });
      const ports = await listeningPorts();
      await Promise.all(services.map((service) => this.checkOne(service, ports)));
    } catch (error) {
      this.logger.warn(`Health checks failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }

  private async checkOne(service: MonitoredService, ports?: Set<number> | null) {
    const result = await runHealthCheck(
      { expect: service.expect as ServiceExpect, healthUrl: service.healthUrl, timeoutMs: service.timeoutMs },
      ports
    );

    await this.prisma.serviceCheck.create({
      data: {
        error: result.error?.slice(0, 300),
        latencyMs: result.latencyMs,
        ok: result.ok,
        processRunning: result.processRunning,
        reason: result.reason,
        serviceId: service.id,
        slow: result.slow,
        statusCode: result.statusCode
      }
    });
  }

  private async prune() {
    try {
      await this.prisma.serviceCheck.deleteMany({ where: { checkedAt: { lt: new Date(Date.now() - KEEP_CHECKS_MS) } } });
    } catch (error) {
      this.logger.warn(`Pruning checks failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** The OwnManagement backend monitors itself from the first start on. */
  private async ensureSelf() {
    const existing = await this.prisma.monitoredService.findFirst({ where: { source: "self" } });
    if (existing) return;

    const port = this.config.get<number>("PORT", 3000);
    await this.prisma.monitoredService.create({
      data: { healthUrl: `http://127.0.0.1:${port}/api/health`, name: "OwnManagement", sortOrder: 0, source: "self" }
    });
  }

  private async ensureExists(id: string) {
    const service = await this.prisma.monitoredService.findUnique({ where: { id } });
    if (!service) throw new NotFoundException("Backend nicht gefunden");
    return service;
  }

  private async toViews(services: MonitoredService[]): Promise<ServiceView[]> {
    if (!services.length) return [];

    const ids = services.map((service) => service.id);
    const now = Date.now();
    const [day, week, recentRows, lastOkRows] = await Promise.all([
      this.prisma.serviceCheck.groupBy({
        _avg: { latencyMs: true },
        _count: { _all: true },
        by: ["serviceId", "ok"],
        where: { checkedAt: { gte: new Date(now - 24 * 60 * 60 * 1000) }, serviceId: { in: ids } }
      }),
      this.prisma.serviceCheck.groupBy({
        _count: { _all: true },
        by: ["serviceId", "ok"],
        where: { checkedAt: { gte: new Date(now - KEEP_CHECKS_MS) }, serviceId: { in: ids } }
      }),
      Promise.all(
        ids.map((serviceId) =>
          this.prisma.serviceCheck.findMany({ orderBy: { checkedAt: "desc" }, take: RECENT_CHECKS, where: { serviceId } })
        )
      ),
      this.prisma.serviceCheck.groupBy({ _max: { checkedAt: true }, by: ["serviceId"], where: { ok: true, serviceId: { in: ids } } })
    ]);

    const uptime = (rows: { serviceId: string; ok: boolean; _count: { _all: number } }[], id: string) => {
      const own = rows.filter((row) => row.serviceId === id);
      const total = own.reduce((sum, row) => sum + row._count._all, 0);
      const ok = own.find((row) => row.ok)?._count._all ?? 0;
      return total ? Math.round((ok / total) * 1000) / 10 : null;
    };

    return services.map((service, index) => {
      const recent = recentRows[index];
      const latest = recent[0] ?? null;
      const lastOkAt = lastOkRows.find((row) => row.serviceId === service.id)?._max.checkedAt ?? null;

      return {
        avgLatency24h: roundOrNull(day.find((row) => row.serviceId === service.id && row.ok)?._avg.latencyMs ?? null),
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
        lastOkAt: lastOkAt?.toISOString() ?? null,
        name: service.name,
        reason: latest && !latest.ok ? ((latest.reason as ServiceReason | null) ?? "error") : null,
        recent: [...recent].reverse().map((check) => ({
          checkedAt: check.checkedAt.toISOString(),
          latencyMs: check.latencyMs,
          state: check.ok ? (check.slow ? "slow" : "ok") : "fail"
        })),
        source: service.source as ServiceSource,
        status: statusOf(service, recent),
        timeoutMs: service.timeoutMs,
        uptime24h: uptime(day, service.id),
        uptime7d: uptime(week, service.id)
      };
    });
  }
}

/** `recent` is newest first. */
function statusOf(service: MonitoredService, recent: ServiceCheck[]): ServiceStatus {
  if (!service.enabled) return "paused";
  if (!recent.length) return "unknown";

  const latest = recent[0];
  if (latest.ok) return latest.slow ? "slow" : "online";

  // A missing process is clear right away, other failures need a second one in a row.
  if (latest.reason === "process_missing") return "offline";

  const failedInRow = recent.slice(0, FAILS_FOR_OFFLINE).filter((check) => !check.ok).length;
  return failedInRow >= FAILS_FOR_OFFLINE || recent.length < FAILS_FOR_OFFLINE ? "offline" : "slow";
}

function failingSince(recent: ServiceCheck[]) {
  if (!recent.length || recent[0].ok) return null;

  let first = recent[0];
  for (const check of recent) {
    if (check.ok) break;
    first = check;
  }
  return first.checkedAt.toISOString();
}

function roundOrNull(value: number | null) {
  return value === null ? null : Math.round(value);
}
