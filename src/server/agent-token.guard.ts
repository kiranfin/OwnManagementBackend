import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, createParamDecorator } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { bearerToken, hashAgentToken } from "./agent-token";

/** One account's server on the machine of an agent. */
export type AgentServer = { id: string; name: string; userId: string; connectCodeId: string | null };

/** The agent a token belongs to with the servers of every account it reports for, put on the request by `AgentTokenGuard`. */
export type AgentIdentity = { agentId: string; servers: AgentServer[] };

type AgentRequest = { headers: { authorization?: string }; agentIdentity?: AgentIdentity };

/** Agents do not have a user account: the token in the header is their only identity. */
@Injectable()
export class AgentTokenGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AgentRequest>();
    const token = bearerToken(request.headers.authorization);

    if (!token) throw new UnauthorizedException("Agent-Token fehlt");

    const agent = await this.prisma.serverAgent.findUnique({
      select: { id: true, servers: { orderBy: { createdAt: "asc" }, select: { connectCodeId: true, id: true, name: true, userId: true } } },
      where: { tokenHash: hashAgentToken(token) }
    });

    // An agent whose last server was removed has nothing left to report for: it is treated like an unknown token.
    if (!agent?.servers.length) throw new UnauthorizedException("Agent-Token ungültig");

    request.agentIdentity = { agentId: agent.id, servers: agent.servers };
    return true;
  }
}

/** The authenticated agent, in controller methods behind `AgentTokenGuard`. */
export const CurrentAgent = createParamDecorator((_data: unknown, context: ExecutionContext): AgentIdentity => {
  const request = context.switchToHttp().getRequest<AgentRequest>();
  if (!request.agentIdentity) throw new UnauthorizedException("Agent-Token fehlt");
  return request.agentIdentity;
});
