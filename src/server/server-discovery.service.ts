import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AgentCommandsService } from "./agent-commands.service";
import { agentStateOf } from "./agent-state";
import { localPort } from "./local-port";
import { MonitoredServicesService } from "./monitored-services.service";
import { ServerLiveStore } from "./server-live.store";
import { ServersService } from "./servers.service";
import { DiscoveredService } from "./server.types";

/** "Neu erkannt": backends the agent found on its machine that are not monitored and not dismissed. */
@Injectable()
export class ServerDiscoveryService {
  constructor(
    private readonly commands: AgentCommandsService,
    private readonly prisma: PrismaService,
    private readonly servers: ServersService,
    private readonly services: MonitoredServicesService,
    private readonly store: ServerLiveStore
  ) {}

  async list(userId: string, serverId: string): Promise<DiscoveredService[]> {
    const server = await this.servers.get(userId, serverId);
    if (agentStateOf(server.lastSeenAt) !== "online") return [];

    // Right after a backend restart the agent's last scan is gone until its next one, so ask for a fresh scan.
    if (!this.store.getScan(serverId)) await this.commands.request(server, { type: "discover" });

    const known = await this.services.knownTargets(serverId);
    const knownPorts = new Set(known.map((service) => localPort(service.kind, service.target)).filter((port): port is number => port !== null));
    const knownContainers = new Set(known.filter((service) => service.kind === "docker").map((service) => service.target));
    const dismissed = new Set(
      (await this.prisma.dismissedDiscovery.findMany({ select: { key: true }, where: { key: { startsWith: `${serverId}:` } } })).map((row) => row.key)
    );

    return (this.store.getScan(serverId) ?? [])
      .filter((service) => !isKnown(service, knownPorts, knownContainers) && !dismissed.has(service.key))
      .sort((a, b) => (a.port ?? Infinity) - (b.port ?? Infinity));
  }

  /** The key starts with the id of the server it was found on, which must be the user's. */
  async dismiss(userId: string, key: string) {
    await this.servers.get(userId, key.split(":")[0]);
    await this.prisma.dismissedDiscovery.upsert({ create: { key }, update: {}, where: { key } });
    return { success: true as const };
  }
}

/** A find is known when its port is monitored by any kind, or when it is a container that is monitored by name. */
function isKnown(service: DiscoveredService, knownPorts: Set<number>, knownContainers: Set<string>) {
  if (service.kind === "docker") return knownContainers.has(service.suggestedTarget);
  return service.port !== null && knownPorts.has(service.port);
}
