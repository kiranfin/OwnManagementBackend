import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AgentBundleService } from "./agent-bundle.service";
import { AgentCommandsService } from "./agent-commands.service";
import { CheckPayload, checkPayload } from "./agent-payload";
import { needsNewerAgent } from "./agent-state";
import { optionsOf } from "./check-options";
import { AgentServer } from "./agent-token.guard";
import { AgentReportDto, CheckReportDto, DiscoveredReportDto } from "./dto/agent.dto";
import { ServerChanges } from "./server-changes";
import { ServerConnectService } from "./server-connect.service";
import { ServerLiveStore } from "./server-live.store";
import { MinuteAverage, NetDelta, liveOf, netDelta, valuesOf } from "./server-samples";
import { dayKey } from "./uptime-days";
import { CheckKind, DiscoveredService, NameSource, ServiceExpect } from "./server.types";

/** Agents ask for checks and scans on these schedules, the backend decides so the agent needs no settings. */
const CHECK_EVERY_SECONDS = 60;
const DISCOVER_EVERY_SECONDS = 120;
/** A check older than this is a leftover from a long outage, it would only distort today's numbers. */
const MAX_CHECK_AGE_MS = 60 * 60 * 1000;
const MAX_CHECK_FUTURE_MS = 60 * 1000;
const PORT_NAME_PREFIX = "Dienst auf Port";

export type AgentReportAnswer = {
  services: (CheckPayload & { id: string })[];
  checkEverySeconds: number;
  discoverEverySeconds: number;
  latestVersion: string | null;
};

/** Takes what an agent reports and turns it into live values, minute samples, traffic counters and check history. */
@Injectable()
export class AgentIngestService {
  private readonly logger = new Logger(AgentIngestService.name);

  constructor(
    private readonly bundle: AgentBundleService,
    private readonly commands: AgentCommandsService,
    private readonly changes: ServerChanges,
    private readonly config: ConfigService,
    private readonly connect: ServerConnectService,
    private readonly prisma: PrismaService,
    private readonly store: ServerLiveStore
  ) {}

  async handleReport(server: AgentServer, report: AgentReportDto): Promise<AgentReportAnswer> {
    const now = new Date();

    await this.recordStats(server.id, report, now);
    await this.recordChecks(server.id, report.checks);

    if (report.discovered) this.store.setScan(server.id, report.discovered.map((entry) => toDiscovered(server.id, entry)));
    for (const answer of report.results ?? []) this.commands.complete(server.id, answer.commandId, answer.result ?? null);

    await this.connect.firstReport(server);
    this.changes.notify(server.userId);

    const services = await this.prisma.monitoredService.findMany({
      orderBy: { sortOrder: "asc" },
      select: { expect: true, id: true, kind: true, options: true, target: true, timeoutMs: true },
      where: { enabled: true, serverId: server.id }
    });

    return {
      checkEverySeconds: CHECK_EVERY_SECONDS,
      discoverEverySeconds: DISCOVER_EVERY_SECONDS,
      latestVersion: this.bundle.latestVersion(),
      // An agent that does not know a kind would only report errors for it, so it is not told about those services.
      services: services
        .filter((service) => !needsNewerAgent(service.kind as CheckKind, report.version))
        .map((service) => ({
          ...checkPayload({
            expect: service.expect as ServiceExpect,
            kind: service.kind as CheckKind,
            options: optionsOf(service.options),
            target: service.target,
            timeoutMs: service.timeoutMs
          }),
          id: service.id
        }))
    };
  }

  /**
   * Stores check results of services that really belong to `serverId` (an agent cannot write for another server)
   * and counts them into the day totals behind the 30 day bars.
   */
  async recordChecks(serverId: string, checks: CheckReportDto[]) {
    const now = Date.now();
    const fresh = checks.filter((check) => {
      const age = now - new Date(check.checkedAt).getTime();
      return age <= MAX_CHECK_AGE_MS && age >= -MAX_CHECK_FUTURE_MS;
    });
    if (!fresh.length) return;

    const known = await this.prisma.monitoredService.findMany({
      select: { id: true },
      where: { id: { in: [...new Set(fresh.map((check) => check.serviceId))] }, serverId }
    });
    const knownIds = new Set(known.map((service) => service.id));
    const accepted = fresh.filter((check) => knownIds.has(check.serviceId));
    if (!accepted.length) return;

    const timeZone = this.config.getOrThrow<string>("APP_TIME_ZONE");

    await this.prisma.$transaction([
      this.prisma.serviceCheck.createMany({
        data: accepted.map((check) => ({
          checkedAt: new Date(check.checkedAt),
          details: check.details ? (check.details as unknown as Prisma.InputJsonObject) : undefined,
          error: check.error?.slice(0, 300),
          latencyMs: check.latencyMs,
          ok: check.ok,
          processRunning: check.processRunning,
          reason: check.reason,
          serviceId: check.serviceId,
          slow: check.slow,
          statusCode: check.statusCode
        }))
      }),
      ...dayTotals(accepted, timeZone).map((total) =>
        this.prisma.serviceUptimeDay.upsert({
          create: total,
          update: {
            checks: { increment: total.checks },
            okChecks: { increment: total.okChecks },
            slowChecks: { increment: total.slowChecks }
          },
          where: { serviceId_day: { day: total.day, serviceId: total.serviceId } }
        })
      )
    ]);
  }

  private async recordStats(serverId: string, report: AgentReportDto, now: Date) {
    const net = report.stats.net;
    const delta = net ? netDelta(this.store.counters.get(serverId) ?? null, { ...net, at: now.getTime() }) : null;
    if (net) this.store.counters.set(serverId, { ...net, at: now.getTime() });

    const values = valuesOf(report.stats, delta);
    this.store.setLive(serverId, liveOf(values, now));

    const average = this.store.averages.get(serverId) ?? new MinuteAverage();
    this.store.averages.set(serverId, average);
    const { mean, minute } = average.add(now, values);

    const current = await this.prisma.server.findUnique({ select: { trafficMonth: true }, where: { id: serverId } });
    if (!current) {
      this.logger.warn(`Report for removed server ${serverId} ignored`);
      return;
    }

    await this.prisma.$transaction([
      this.prisma.server.update({
        data: {
          agentVersion: report.version,
          info: report.info as unknown as Prisma.InputJsonObject,
          lastSeenAt: now,
          ...trafficUpdate(current.trafficMonth, dayKey(now, this.config.getOrThrow<string>("APP_TIME_ZONE")).slice(0, 7), delta)
        },
        where: { id: serverId }
      }),
      this.prisma.serverSample.upsert({
        create: { at: minute, serverId, ...mean },
        update: mean,
        where: { serverId_at: { at: minute, serverId } }
      })
    ]);
  }
}

/** Adds the interval's traffic to the month counters, or restarts them when a new month began. */
function trafficUpdate(storedMonth: string | null, month: string, delta: NetDelta | null) {
  const inBytes = BigInt(Math.round(delta?.inBytes ?? 0));
  const outBytes = BigInt(Math.round(delta?.outBytes ?? 0));

  return storedMonth === month
    ? { trafficInBytes: { increment: inBytes }, trafficOutBytes: { increment: outBytes } }
    : { trafficInBytes: inBytes, trafficMonth: month, trafficOutBytes: outBytes };
}

function dayTotals(checks: CheckReportDto[], timeZone: string) {
  const totals = new Map<string, { serviceId: string; day: Date; checks: number; okChecks: number; slowChecks: number }>();

  for (const check of checks) {
    const day = new Date(`${dayKey(new Date(check.checkedAt), timeZone)}T00:00:00.000Z`);
    const key = `${check.serviceId}|${day.toISOString()}`;
    const total = totals.get(key) ?? { checks: 0, day, okChecks: 0, serviceId: check.serviceId, slowChecks: 0 };

    total.checks += 1;
    if (check.ok) total.okChecks += 1;
    if (check.ok && check.slow) total.slowChecks += 1;
    totals.set(key, total);
  }

  return [...totals.values()];
}

function toDiscovered(serverId: string, entry: DiscoveredReportDto): DiscoveredService {
  return {
    command: entry.command ?? null,
    details: entry.details ?? null,
    directory: entry.directory ?? null,
    healthPath: entry.healthPath ?? null,
    key: `${serverId}:${entry.key}`,
    // Agents before 1.4.0 only find web addresses.
    kind: entry.kind ?? "http",
    name: entry.name,
    nameSource: entry.nameSource ?? guessNameSource(entry.name),
    port: entry.port ?? null,
    statusCode: entry.statusCode ?? null,
    suggestedTarget: entry.suggestedTarget ?? entry.suggestedUrl,
    via: entry.via
  };
}

/** Agents before 1.3.0 send no source: their port fallback is the only name that is not a real one. */
function guessNameSource(name: string): NameSource {
  return name.startsWith(PORT_NAME_PREFIX) ? "port" : "path";
}
