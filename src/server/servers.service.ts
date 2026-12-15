import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Server } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { generateAgentToken, hashAgentToken } from "./agent-token";
import { CreateServerDto, UpdateServerDto } from "./dto/servers.dto";
import { ServerLiveStore } from "./server-live.store";

export type AgentSetup = {
  /** Shown once, only its hash is stored. */
  agentToken: string;
  /** Null when `PUBLIC_BASE_URL` is not set: the agent would not know where to report. */
  installCommand: string | null;
};

/** The machines the owner monitors. Measuring them is the agent's job, see `AgentIngestService`. */
@Injectable()
export class ServersService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly store: ServerLiveStore
  ) {}

  list(): Promise<Server[]> {
    return this.prisma.server.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  }

  async get(id: string): Promise<Server> {
    const server = await this.prisma.server.findUnique({ where: { id } });
    if (!server) throw new NotFoundException("Server nicht gefunden");
    return server;
  }

  async create(dto: CreateServerDto): Promise<{ server: Server } & AgentSetup> {
    const last = await this.prisma.server.findFirst({ orderBy: { sortOrder: "desc" } });
    const agentToken = generateAgentToken();
    const server = await this.prisma.server.create({
      data: {
        address: dto.address?.trim() || null,
        agentTokenHash: hashAgentToken(agentToken),
        color: dto.color,
        location: dto.location?.trim() || null,
        name: dto.name.trim(),
        provider: dto.provider?.trim() || null,
        short: dto.short.trim(),
        sortOrder: (last?.sortOrder ?? 0) + 1
      }
    });

    return { agentToken, installCommand: this.installCommand(agentToken), server };
  }

  async update(id: string, dto: UpdateServerDto): Promise<Server> {
    await this.get(id);

    return this.prisma.server.update({
      data: {
        address: dto.address === undefined ? undefined : dto.address?.trim() || null,
        color: dto.color,
        location: dto.location === undefined ? undefined : dto.location?.trim() || null,
        name: dto.name?.trim(),
        provider: dto.provider === undefined ? undefined : dto.provider?.trim() || null,
        short: dto.short?.trim()
      },
      where: { id }
    });
  }

  async remove(id: string) {
    await this.get(id);

    if (await this.prisma.monitoredService.count({ where: { serverId: id, source: "self" } })) {
      throw new BadRequestException("Auf diesem Server läuft das OwnManagement-Backend, er kann nicht entfernt werden");
    }

    await this.prisma.server.delete({ where: { id } });
    this.store.forget(id);
    return { success: true as const };
  }

  async reorder(ids: string[]) {
    const known = await this.prisma.server.count({ where: { id: { in: ids } } });
    if (known !== new Set(ids).size) throw new BadRequestException("Die Reihenfolge enthält einen unbekannten Server");

    await this.prisma.$transaction(ids.map((id, index) => this.prisma.server.update({ data: { sortOrder: index }, where: { id } })));
    return { success: true as const };
  }

  /** A new token. The old one stops working at once, so an agent still using it goes quiet until it is reinstalled. */
  async rotateToken(id: string): Promise<AgentSetup> {
    await this.get(id);

    const agentToken = generateAgentToken();
    await this.prisma.server.update({ data: { agentTokenHash: hashAgentToken(agentToken) }, where: { id } });

    return { agentToken, installCommand: this.installCommand(agentToken) };
  }

  private installCommand(token: string): string | null {
    const baseUrl = this.config.get<string | undefined>("PUBLIC_BASE_URL");
    return baseUrl ? `curl -fsSL ${baseUrl}/api/agent/install.sh | sudo bash -s -- ${token}` : null;
  }
}
