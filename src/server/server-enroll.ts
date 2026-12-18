import { ConflictException } from "@nestjs/common";
import { Prisma, Server, ServerAgent, ServerConnectCode } from "@prisma/client";
import { generateAgentToken, hashAgentToken } from "./agent-token";
import { EnrollHintsDto } from "./dto/connect.dto";
import { pickColor, pickShort, providerFromHints } from "./server-naming";

/** What the install script tells the backend about the machine, next to the code. */
export type EnrollInput = {
  /** Content of `/etc/machine-id`, only its hash is stored. */
  machineId: string;
  /** The token the agent on this machine already has: the proof that the machine's agent may be shared. */
  existingToken?: string;
  hints: EnrollHintsDto;
};

export type Enrolled = {
  server: Server;
  agentId: string;
  /** The new token of the agent, shown to the script once. */
  token: string;
  /** Agents that lost their last server because a reconnect moved it, the caller forgets their counters. */
  removedAgentIds: string[];
  /** Everyone whose overview changes: all accounts that use the agent now. */
  userIds: string[];
};

/**
 * Connects the machine of an install script to the account of the code, inside the caller's transaction:
 * the agent is reused (token proof, or the same account on the same machine again) or created, the account gets
 * exactly one server on it, and the agent's token rotates so the script can write the new one. Servers of other accounts
 * on the same agent keep working, they never see the token because only the one agent on the machine uses it.
 */
export async function connectServer(tx: Prisma.TransactionClient, code: ServerConnectCode, input: EnrollInput): Promise<Enrolled> {
  const token = generateAgentToken();
  const machineIdHash = hashAgentToken(input.machineId);

  const found = await findAgent(tx, code.userId, machineIdHash, input.existingToken);
  const ownServer = found ? await tx.server.findFirst({ where: { agentId: found.id, userId: code.userId } }) : null;

  if (code.serverId && ownServer && ownServer.id !== code.serverId) {
    throw new ConflictException(`Dieser Rechner ist schon als ${ownServer.name} verbunden, nimm dort „Erneut verbinden“`);
  }

  const agent = await rotateAgent(tx, found, { machineIdHash, tokenHash: hashAgentToken(token) });
  const { previousAgentId, server } = await attachServer(tx, code, agent.id, ownServer, input.hints);

  const removedAgentIds = previousAgentId && previousAgentId !== agent.id ? await removeAgentWithoutServers(tx, previousAgentId) : [];
  const users = await tx.server.findMany({ select: { userId: true }, where: { agentId: agent.id } });

  return { agentId: agent.id, removedAgentIds, server, token, userIds: [...new Set(users.map((entry) => entry.userId))] };
}

/** Knowing the token of the machine's agent is the only way to link to an agent of another account. A machine id is no secret. */
async function findAgent(tx: Prisma.TransactionClient, userId: string, machineIdHash: string, existingToken: string | undefined): Promise<ServerAgent | null> {
  if (existingToken) {
    const byToken = await tx.serverAgent.findUnique({ where: { tokenHash: hashAgentToken(existingToken) } });
    if (byToken) return byToken;
  }

  return tx.serverAgent.findFirst({ where: { machineIdHash, servers: { some: { userId } } } });
}

function rotateAgent(tx: Prisma.TransactionClient, found: ServerAgent | null, data: { tokenHash: string; machineIdHash: string }): Promise<ServerAgent> {
  return found ? tx.serverAgent.update({ data, where: { id: found.id } }) : tx.serverAgent.create({ data });
}

/** The account's server on the agent: the bound one of a reconnect (moved here), the one it has already, or a new one. */
async function attachServer(tx: Prisma.TransactionClient, code: ServerConnectCode, agentId: string, ownServer: Server | null, hints: EnrollHintsDto) {
  if (code.serverId) {
    const previous = await tx.server.findUnique({ select: { agentId: true }, where: { id: code.serverId } });
    const server = await tx.server.update({ data: { agentId, connectCodeId: code.id }, where: { id: code.serverId } });
    return { previousAgentId: previous?.agentId ?? null, server };
  }

  if (ownServer) return { previousAgentId: null, server: await tx.server.update({ data: { connectCodeId: code.id }, where: { id: ownServer.id } }) };

  return { previousAgentId: null, server: await createServer(tx, code, agentId, hints) };
}

async function createServer(tx: Prisma.TransactionClient, code: ServerConnectCode, agentId: string, hints: EnrollHintsDto) {
  const existing = await tx.server.findMany({ orderBy: { sortOrder: "desc" }, select: { color: true, short: true, sortOrder: true }, where: { userId: code.userId } });

  return tx.server.create({
    data: {
      address: code.address,
      agentId,
      color: pickColor(existing.map((entry) => entry.color)),
      connectCodeId: code.id,
      name: code.name,
      provider: providerFromHints(hints.vendor, hints.model),
      short: pickShort(code.name, existing.map((entry) => entry.short)),
      sortOrder: (existing[0]?.sortOrder ?? 0) + 1,
      userId: code.userId
    }
  });
}

async function removeAgentWithoutServers(tx: Prisma.TransactionClient, agentId: string): Promise<string[]> {
  const removed = await tx.serverAgent.deleteMany({ where: { id: agentId, servers: { none: {} } } });
  return removed.count > 0 ? [agentId] : [];
}
