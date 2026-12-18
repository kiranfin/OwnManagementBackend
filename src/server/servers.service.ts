import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Server } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { UpdateServerDto } from "./dto/servers.dto";
import { ServerChanges } from "./server-changes";
import { ServerLiveStore } from "./server-live.store";

/** The machines a user monitors. Every query is scoped to that user. Measuring is the agent's job, see `AgentIngestService`. */
@Injectable()
export class ServersService {
  constructor(
    private readonly changes: ServerChanges,
    private readonly prisma: PrismaService,
    private readonly store: ServerLiveStore
  ) {}

  list(userId: string): Promise<Server[]> {
    return this.prisma.server.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], where: { userId } });
  }

  async get(userId: string, id: string): Promise<Server> {
    const server = await this.prisma.server.findFirst({ where: { id, userId } });
    if (!server) throw new NotFoundException("Server nicht gefunden");
    return server;
  }

  async update(userId: string, id: string, dto: UpdateServerDto): Promise<Server> {
    await this.get(userId, id);

    const server = await this.prisma.server.update({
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

    this.changes.notify(userId);
    return server;
  }

  /** Deletes the server with its backends and history (cascade) and the discoveries the user dismissed for it. */
  async remove(userId: string, id: string) {
    await this.get(userId, id);

    await this.prisma.$transaction([
      this.prisma.dismissedDiscovery.deleteMany({ where: { key: { startsWith: `${id}:` } } }),
      this.prisma.server.delete({ where: { id } })
    ]);
    this.store.forget(id);
    this.changes.notify(userId);
    return { success: true as const };
  }

  async reorder(userId: string, ids: string[]) {
    const known = await this.prisma.server.count({ where: { id: { in: ids }, userId } });
    if (known !== new Set(ids).size) throw new BadRequestException("Die Reihenfolge enthält einen unbekannten Server");

    await this.prisma.$transaction(ids.map((id, index) => this.prisma.server.update({ data: { sortOrder: index }, where: { id } })));
    this.changes.notify(userId);
    return { success: true as const };
  }
}
