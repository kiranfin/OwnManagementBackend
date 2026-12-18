import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Server } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AgentBundleService } from "./agent-bundle.service";
import { MonitoredServicesService } from "./monitored-services.service";
import { ServerConnectService, PendingConnect } from "./server-connect.service";
import { ServerLiveStore } from "./server-live.store";
import { EMPTY_COUNTS, toServerView } from "./server-view";
import { ServiceView } from "./service-views";
import { ServersService } from "./servers.service";
import { ServerView, ServiceCounts, UptimeDay } from "./server.types";
import { UPTIME_DAYS, buildUptimeDays } from "./uptime-days";

export type ServerOverview = {
  servers: ServerView[];
  services: ServiceView[];
  summary: ServiceCounts;
  /** Commands that wait for their server, shown as quiet rows. */
  pending: PendingConnect[];
  days: UptimeDay[];
  lastIncidentAt: string | null;
  updatedAt: string;
};

/** Everything the module page and the Heute tile need, in one call. */
@Injectable()
export class ServerOverviewService {
  constructor(
    private readonly bundle: AgentBundleService,
    private readonly config: ConfigService,
    private readonly connect: ServerConnectService,
    private readonly live: ServerLiveStore,
    private readonly prisma: PrismaService,
    private readonly servers: ServersService,
    private readonly services: MonitoredServicesService
  ) {}

  async overview(userId: string): Promise<ServerOverview> {
    const now = new Date();
    const [servers, services, pending, days, incident] = await Promise.all([
      this.servers.list(userId),
      this.services.list(userId),
      this.connect.pending(userId),
      this.loadDays(userId, now),
      this.prisma.serviceCheck.findFirst({
        orderBy: { checkedAt: "desc" },
        select: { checkedAt: true },
        where: { ok: false, service: { server: { userId } } }
      })
    ]);

    const shared = await this.sharedAgentIds(userId, servers);

    return {
      days,
      lastIncidentAt: incident?.checkedAt.toISOString() ?? null,
      pending,
      servers: servers.map((server) => this.view(server, services.filter((service) => service.serverId === server.id), shared)),
      services,
      summary: countServices(services),
      updatedAt: now.toISOString()
    };
  }

  /** One server as the app shows it, for the answers of create and update. */
  async viewOf(userId: string, server: Server): Promise<ServerView> {
    const [all, shared] = await Promise.all([this.services.list(userId), this.sharedAgentIds(userId, [server])]);
    return this.view(server, all.filter((service) => service.serverId === server.id), shared);
  }

  private view(server: Server, services: ServiceView[], shared: Set<string>) {
    return toServerView(
      server,
      this.live.getLive(server.id),
      services.length ? countServices(services) : EMPTY_COUNTS,
      this.bundle.latestVersion(),
      shared.has(server.agentId)
    );
  }

  /** The agents of these servers that also have a server of another account, in one query for the whole list. */
  private async sharedAgentIds(userId: string, servers: Server[]): Promise<Set<string>> {
    if (!servers.length) return new Set();

    const rows = await this.prisma.server.findMany({
      distinct: ["agentId"],
      select: { agentId: true },
      where: { agentId: { in: servers.map((server) => server.agentId) }, userId: { not: userId } }
    });
    return new Set(rows.map((row) => row.agentId));
  }

  private async loadDays(userId: string, now: Date) {
    const since = new Date(now.getTime() - (UPTIME_DAYS + 2) * 24 * 60 * 60 * 1000);
    const rows = await this.prisma.serviceUptimeDay.findMany({ where: { day: { gte: since }, service: { server: { userId } } } });
    return buildUptimeDays(rows, now, this.config.getOrThrow<string>("APP_TIME_ZONE"));
  }
}

/** Paused services are left out. A service with an unknown status (agent gone) counts in the total only, a warning counts as slow. */
export function countServices(services: ServiceView[]): ServiceCounts {
  const active = services.filter((service) => service.status !== "paused");

  return {
    offline: active.filter((service) => service.status === "offline").length,
    online: active.filter((service) => service.status === "online").length,
    slow: active.filter((service) => service.status === "slow" || service.status === "warning").length,
    total: active.length
  };
}
