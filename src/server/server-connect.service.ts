import { BadRequestException, ConflictException, GoneException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { Prisma, ServerConnectCode } from "@prisma/client";
import { LiveHubService } from "../live/live-hub.service";
import { PrismaService } from "../prisma/prisma.service";
import { AgentCommandsService } from "./agent-commands.service";
import { generateAgentToken, hashAgentToken } from "./agent-token";
import { AddressMatch, ConnectEvent, ConnectStage, failReasonText, matchSource, nextStage } from "./connect-stage";
import { connectCommand, formatConnectCode, generateConnectCode, hashConnectCode, isValidConnectCode, normalizeConnectCode } from "./connect-code";
import { CreateConnectDto, EnrollDto, EnrollHintsDto } from "./dto/connect.dto";
import { checkAddress } from "./server-address";
import { ServerChanges } from "./server-changes";
import { pickColor, pickShort, providerFromHints } from "./server-naming";

const CODE_MINUTES = 60;
const CODE_MAX_USES = 1;
/** The source IPs of recent installs are kept in memory only, this many at most. */
const MAX_REMEMBERED_MATCHES = 200;
/** A command can be withdrawn until its server exists. */
const CANCELLABLE_STAGES: ConnectStage[] = ["open", "started", "failed"];
const EXPIRED_MESSAGE = "Der Befehl ist abgelaufen, hol dir in der App einen neuen";

export type ConnectCommand = { connectId: string; code: string; command: string; expiresAt: string };
export type ConnectedServer = { id: string; name: string };
export type ConnectStatus = {
  expiresAt: string;
  servers: ConnectedServer[];
  stage: ConnectStage;
  failReason: string | null;
  addressMatch: AddressMatch | null;
};
export type EnrollAnswer = { serverId: string; name: string; token: string };
/** A command that is waiting for its server, shown as a row in the app. */
export type PendingConnect = { connectId: string; name: string; address: string; expiresAt: string; stage: ConnectStage };

/** Pushed to the app over the live socket whenever a code changes its stage. */
export type ConnectProgress = { type: "connect.progress"; connectId: string; stage: ConnectStage; failReason: string | null; addressMatch: AddressMatch | null; server: ConnectedServer | null };

/**
 * "Server verbinden": the app asks for a short lived command for a named server, the install script on that server
 * trades the code for an agent token. The user never sees a token, a code only ever works for the account that created
 * it, and every step it takes (script fetched, agent installed, first report) is pushed to the app.
 */
@Injectable()
export class ServerConnectService {
  private readonly logger = new Logger(ServerConnectService.name);
  /** connectId -> where the install came from. Not stored in the database, an IP is nothing to keep. */
  private readonly matches = new Map<string, AddressMatch>();

  constructor(
    private readonly changes: ServerChanges,
    private readonly commands: AgentCommandsService,
    private readonly hub: LiveHubService,
    private readonly prisma: PrismaService
  ) {}

  /**
   * A new command for one server. It replaces the live command of the same purpose (same name, or bound to that server),
   * so there is at most one per server. A new server needs a name and an address, a bound code ("Erneut verbinden")
   * takes both from the server it belongs to.
   */
  async createCode(userId: string, baseUrl: string, dto: CreateConnectDto): Promise<ConnectCommand> {
    const target = await this.targetOf(userId, dto);

    const code = generateConnectCode();
    const expiresAt = new Date(Date.now() + CODE_MINUTES * 60 * 1000);
    const replaced: Prisma.ServerConnectCodeWhereInput = dto.serverId
      ? { serverId: dto.serverId, userId }
      : { name: { equals: target.name, mode: "insensitive" }, serverId: null, userId };
    const [, created] = await this.prisma.$transaction([
      this.prisma.serverConnectCode.deleteMany({ where: replaced }),
      this.prisma.serverConnectCode.create({
        data: { ...target, codeHash: hashConnectCode(code), expiresAt, maxUses: CODE_MAX_USES, serverId: dto.serverId, userId }
      })
    ]);

    this.changes.notify(userId);

    return { code: formatConnectCode(code), command: connectCommand(baseUrl, code), connectId: created.id, expiresAt: expiresAt.toISOString() };
  }

  /** Where the command goes, and a name and address the app shows while waiting. Someone else's server answers 404. */
  private async targetOf(userId: string, dto: CreateConnectDto): Promise<{ name: string; address: string; resolved: string[] }> {
    if (dto.serverId) {
      const server = await this.prisma.server.findFirst({ select: { address: true, name: true }, where: { id: dto.serverId, userId } });
      if (!server) throw new NotFoundException("Server nicht gefunden");
      return { address: server.address ?? "", name: server.name, resolved: [] };
    }

    const name = dto.name?.trim() ?? "";
    if (!name) throw new BadRequestException("Der Name fehlt");

    const check = await checkAddress(dto.address ?? "");
    if (check.kind === "invalid") throw new BadRequestException("Die Adresse ist keine gültige IP oder Domain");

    return { address: check.normalized, name, resolved: check.resolved };
  }

  /** Where a command stands, for the waiting state of the app when the live socket is down. Someone else's id answers 404. */
  async status(userId: string, connectId: string): Promise<ConnectStatus> {
    const code = await this.prisma.serverConnectCode.findFirst({
      select: { enrolled: { orderBy: { createdAt: "asc" }, select: { id: true, name: true } }, expiresAt: true, failReason: true, stage: true },
      where: { id: connectId, userId }
    });
    if (!code) throw new NotFoundException("Befehl nicht gefunden");

    return {
      addressMatch: this.matches.get(connectId) ?? null,
      expiresAt: code.expiresAt.toISOString(),
      failReason: failReasonText(code.failReason),
      servers: code.enrolled,
      stage: code.stage as ConnectStage
    };
  }

  /**
   * Withdraws a command that did not connect anything yet. The row disappears from the overview at once; a script that
   * runs later gets the usual "expired or unknown" answer. Once a server exists it has to be removed as a server.
   */
  async cancel(userId: string, connectId: string): Promise<void> {
    const code = await this.prisma.serverConnectCode.findFirst({ select: { stage: true }, where: { id: connectId, userId } });
    if (!code) throw new NotFoundException("Befehl nicht gefunden");

    const deleted = await this.prisma.serverConnectCode.deleteMany({ where: { id: connectId, stage: { in: CANCELLABLE_STAGES }, userId } });
    if (deleted.count === 0) throw new ConflictException("Der Server ist schon verbunden, entferne ihn als Server");

    this.matches.delete(connectId);
    this.changes.notify(userId);
  }

  /** The commands of the user that no server used yet, newest last. They show as "wartet auf Verbindung". */
  async pending(userId: string): Promise<PendingConnect[]> {
    const rows = await this.prisma.serverConnectCode.findMany({
      orderBy: { createdAt: "asc" },
      select: { address: true, expiresAt: true, id: true, name: true, stage: true },
      where: { expiresAt: { gt: new Date() }, serverId: null, stage: { in: ["open", "started", "failed"] }, userId }
    });

    return rows.map((row) => ({ address: row.address, connectId: row.id, expiresAt: row.expiresAt.toISOString(), name: row.name, stage: row.stage as ConnectStage }));
  }

  /** The install script was fetched. True when the code is live, unknown and expired look the same. */
  async scriptFetched(rawCode: string): Promise<boolean> {
    const code = await this.findCode(rawCode);
    if (!code || !isLive(code, new Date())) return false;

    await this.advance(code, "fetched");
    return true;
  }

  /** The script stopped with an error. A code that is unknown or no longer live is ignored without an answer to learn from. */
  async scriptFailed(rawCode: string, reasonKey: string): Promise<void> {
    const code = await this.findCode(rawCode);
    if (code && isLive(code, new Date())) await this.advance(code, "failed", reasonKey);
  }

  /** The first report of a freshly connected agent: the last step of the checklist. A conditional update, so later reports cost nothing more. */
  async firstReport(server: { id: string; name: string; userId: string; connectCodeId: string | null }): Promise<void> {
    if (!server.connectCodeId) return;

    const moved = await this.prisma.serverConnectCode.updateMany({ data: { stage: "reporting" }, where: { id: server.connectCodeId, stage: "enrolled" } });
    if (moved.count > 0) this.publish(server.userId, server.connectCodeId, "reporting", null, { id: server.id, name: server.name });
  }

  /**
   * Trades a code for an agent token. The use is counted with a conditional update, so two servers enrolling at the same
   * moment cannot both get through. The machine id decides between "same server again" and "a new server".
   */
  async enroll(dto: EnrollDto, sourceIp?: string): Promise<EnrollAnswer> {
    const code = await this.findCode(dto.code);
    if (!code) throw new GoneException(EXPIRED_MESSAGE);

    const answer = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.serverConnectCode.updateMany({
        data: { failReason: null, stage: "enrolled", uses: { increment: 1 } },
        where: { expiresAt: { gt: new Date() }, id: code.id, uses: { lt: code.maxUses } }
      });
      if (claimed.count === 0) throw new GoneException(EXPIRED_MESSAGE);

      const token = generateAgentToken();
      const server = await this.connectServer(tx, code, hashAgentToken(dto.machineId), token, dto.hints);

      return { name: server.name, serverId: server.id, token };
    });

    this.afterEnroll(code, answer, matchSource(sourceIp, code.resolved));
    return answer;
  }

  private afterEnroll(code: ServerConnectCode, answer: EnrollAnswer, match: AddressMatch | null) {
    this.remember(code.id, match);
    this.publish(code.userId, code.id, "enrolled", null, { id: answer.serverId, name: answer.name });
    this.changes.notify(code.userId);

    // Asks for a scan right away, so the backends are there when the app reaches the last step. The agent also scans once
    // at its start, this only helps when it is already polling.
    this.commands.request({ id: answer.serverId, name: answer.name }, { type: "discover" }).catch((error: unknown) => {
      this.logger.debug(`No scan right after enroll: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  private async connectServer(tx: Prisma.TransactionClient, code: ServerConnectCode, machineIdHash: string, token: string, hints: EnrollHintsDto) {
    const tokenData = { agentTokenHash: hashAgentToken(token), connectCodeId: code.id, machineIdHash };
    const sameMachine = await tx.server.findFirst({ where: { machineIdHash, userId: code.userId } });

    if (code.serverId) {
      if (sameMachine && sameMachine.id !== code.serverId) {
        throw new ConflictException(`Dieser Rechner ist schon als ${sameMachine.name} verbunden, nimm dort „Erneut verbinden“`);
      }
      return tx.server.update({ data: tokenData, where: { id: code.serverId } });
    }

    if (sameMachine) return tx.server.update({ data: tokenData, where: { id: sameMachine.id } });

    const existing = await tx.server.findMany({ orderBy: { sortOrder: "desc" }, select: { color: true, short: true, sortOrder: true }, where: { userId: code.userId } });

    return tx.server.create({
      data: {
        ...tokenData,
        address: code.address,
        color: pickColor(existing.map((entry) => entry.color)),
        name: code.name,
        provider: providerFromHints(hints.vendor, hints.model),
        short: pickShort(code.name, existing.map((entry) => entry.short)),
        sortOrder: (existing[0]?.sortOrder ?? 0) + 1,
        userId: code.userId
      }
    });
  }

  /** Moves the code to the next stage, only when nothing else moved it in between, and tells the app. */
  private async advance(code: ServerConnectCode, event: ConnectEvent, reasonKey: string | null = null) {
    const next = nextStage(code.stage as ConnectStage, event);
    if (!next) return;

    const moved = await this.prisma.serverConnectCode.updateMany({
      data: { failReason: next === "failed" ? reasonKey : null, stage: next },
      where: { id: code.id, stage: code.stage }
    });
    if (moved.count > 0) this.publish(code.userId, code.id, next, next === "failed" ? reasonKey : null, null);
  }

  private publish(userId: string, connectId: string, stage: ConnectStage, reasonKey: string | null, server: ConnectedServer | null) {
    const event: ConnectProgress = { addressMatch: this.matches.get(connectId) ?? null, connectId, failReason: failReasonText(reasonKey), server, stage, type: "connect.progress" };
    this.hub.send(userId, event);
  }

  private remember(connectId: string, match: AddressMatch | null) {
    if (!match) return;

    this.matches.set(connectId, match);
    if (this.matches.size > MAX_REMEMBERED_MATCHES) this.matches.delete(this.matches.keys().next().value as string);
  }

  private findCode(rawCode: string): Promise<ServerConnectCode | null> {
    const normalized = normalizeConnectCode(rawCode);
    return isValidConnectCode(normalized) ? this.prisma.serverConnectCode.findUnique({ where: { codeHash: hashConnectCode(normalized) } }) : Promise.resolve(null);
  }
}

function isLive(code: Pick<ServerConnectCode, "expiresAt" | "maxUses" | "uses">, now: Date): boolean {
  return code.expiresAt > now && code.uses < code.maxUses;
}
