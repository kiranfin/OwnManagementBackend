import { ConflictException, GoneException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, ServerConnectCode } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { generateAgentToken, hashAgentToken } from "./agent-token";
import { connectCommand, formatConnectCode, generateConnectCode, hashConnectCode, isValidConnectCode, normalizeConnectCode } from "./connect-code";
import { EnrollDto } from "./dto/connect.dto";
import { nameFromHostname, pickColor, pickShort, providerFromHints } from "./server-naming";

const OPEN_CODE_MINUTES = 60;
const OPEN_CODE_MAX_USES = 10;
const BOUND_CODE_MAX_USES = 1;
const EXPIRED_MESSAGE = "Der Befehl ist abgelaufen, hol dir in der App einen neuen";

export type ConnectCommand = { connectId: string; code: string; command: string; expiresAt: string };
export type ConnectStatus = { expiresAt: string; servers: { id: string; name: string }[] };
export type EnrollAnswer = { serverId: string; name: string; token: string };

/**
 * "Server verbinden": the app asks for a short lived code, the install script on the server trades it for an agent token.
 * The user never sees a token, and a code only ever works for the account that created it.
 */
@Injectable()
export class ServerConnectService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * A new command. It replaces the open code of the same kind (open, or bound to that server), so there is always at most
   * one live command per purpose. A bound code is single use and needs the server to belong to the user.
   */
  async createCode(userId: string, baseUrl: string, serverId?: string): Promise<ConnectCommand> {
    if (serverId) await this.requireServer(userId, serverId);

    const code = generateConnectCode();
    const expiresAt = new Date(Date.now() + OPEN_CODE_MINUTES * 60 * 1000);
    const [, created] = await this.prisma.$transaction([
      this.prisma.serverConnectCode.deleteMany({ where: { serverId: serverId ?? null, userId } }),
      this.prisma.serverConnectCode.create({
        data: { codeHash: hashConnectCode(code), expiresAt, maxUses: serverId ? BOUND_CODE_MAX_USES : OPEN_CODE_MAX_USES, serverId, userId }
      })
    ]);

    return { code: formatConnectCode(code), command: connectCommand(baseUrl, code), connectId: created.id, expiresAt: expiresAt.toISOString() };
  }

  /** Which servers connected with this code, for the waiting state of the app. Someone else's id answers 404. */
  async status(userId: string, connectId: string): Promise<ConnectStatus> {
    const code = await this.prisma.serverConnectCode.findFirst({
      select: { enrolled: { orderBy: { createdAt: "asc" }, select: { id: true, name: true } }, expiresAt: true },
      where: { id: connectId, userId }
    });
    if (!code) throw new NotFoundException("Befehl nicht gefunden");

    return { expiresAt: code.expiresAt.toISOString(), servers: code.enrolled };
  }

  /** Whether the install script may be served for this code. Unknown and expired look the same. */
  async isUsable(rawCode: string): Promise<boolean> {
    const code = await this.findCode(rawCode);
    return Boolean(code && isLive(code, new Date()));
  }

  /**
   * Trades a code for an agent token. The use is counted with a conditional update, so ten servers enrolling at the same
   * moment cannot get past the limit. The machine id decides between "same server again" and "a new server".
   */
  async enroll(dto: EnrollDto): Promise<EnrollAnswer> {
    const code = await this.findCode(dto.code);
    if (!code) throw new GoneException(EXPIRED_MESSAGE);

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.serverConnectCode.updateMany({
        data: { uses: { increment: 1 } },
        where: { expiresAt: { gt: now }, id: code.id, uses: { lt: code.maxUses } }
      });
      if (claimed.count === 0) throw new GoneException(EXPIRED_MESSAGE);

      const token = generateAgentToken();
      const machineIdHash = hashAgentToken(dto.machineId);
      const server = await this.connectServer(tx, code, machineIdHash, token, dto);

      return { name: server.name, serverId: server.id, token };
    });
  }

  private async connectServer(tx: Prisma.TransactionClient, code: ServerConnectCode, machineIdHash: string, token: string, dto: EnrollDto) {
    const tokenData = { agentTokenHash: hashAgentToken(token), connectCodeId: code.id, machineIdHash };
    const sameMachine = await tx.server.findFirst({ where: { machineIdHash, userId: code.userId } });

    if (code.serverId) {
      if (sameMachine && sameMachine.id !== code.serverId) {
        throw new ConflictException(`Dieser Rechner ist schon als ${sameMachine.name} verbunden, nimm dort „Neu verbinden“`);
      }
      return tx.server.update({ data: tokenData, where: { id: code.serverId } });
    }

    if (sameMachine) return tx.server.update({ data: tokenData, where: { id: sameMachine.id } });

    const existing = await tx.server.findMany({ orderBy: { sortOrder: "desc" }, select: { color: true, short: true, sortOrder: true }, where: { userId: code.userId } });
    const name = nameFromHostname(dto.info.hostname, existing.length + 1);

    return tx.server.create({
      data: {
        ...tokenData,
        address: dto.hints.address?.trim() || null,
        color: pickColor(existing.map((entry) => entry.color)),
        name,
        provider: providerFromHints(dto.hints.vendor, dto.hints.model),
        short: pickShort(name, existing.map((entry) => entry.short)),
        sortOrder: (existing[0]?.sortOrder ?? 0) + 1,
        userId: code.userId
      }
    });
  }

  private findCode(rawCode: string): Promise<ServerConnectCode | null> {
    const normalized = normalizeConnectCode(rawCode);
    return isValidConnectCode(normalized) ? this.prisma.serverConnectCode.findUnique({ where: { codeHash: hashConnectCode(normalized) } }) : Promise.resolve(null);
  }

  private async requireServer(userId: string, serverId: string): Promise<void> {
    const server = await this.prisma.server.findFirst({ select: { id: true }, where: { id: serverId, userId } });
    if (!server) throw new NotFoundException("Server nicht gefunden");
  }
}

function isLive(code: Pick<ServerConnectCode, "expiresAt" | "maxUses" | "uses">, now: Date): boolean {
  return code.expiresAt > now && code.uses < code.maxUses;
}
