import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, createParamDecorator } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { bearerToken, hashAgentToken } from "./agent-token";

/** The server an agent token belongs to, put on the request by `AgentTokenGuard`. */
export type AgentServer = { id: string; name: string; userId: string; connectCodeId: string | null };

type AgentRequest = { headers: { authorization?: string }; agentServer?: AgentServer };

/** Agents do not have a user account: the token in the header is their only identity. */
@Injectable()
export class AgentTokenGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AgentRequest>();
    const token = bearerToken(request.headers.authorization);

    if (!token) throw new UnauthorizedException("Agent-Token fehlt");

    const server = await this.prisma.server.findUnique({
      select: { connectCodeId: true, id: true, name: true, userId: true },
      where: { agentTokenHash: hashAgentToken(token) }
    });

    if (!server) throw new UnauthorizedException("Agent-Token ungültig");

    request.agentServer = server;
    return true;
  }
}

/** The server of the authenticated agent, in controller methods behind `AgentTokenGuard`. */
export const CurrentAgentServer = createParamDecorator((_data: unknown, context: ExecutionContext): AgentServer => {
  const request = context.switchToHttp().getRequest<AgentRequest>();
  if (!request.agentServer) throw new UnauthorizedException("Agent-Token fehlt");
  return request.agentServer;
});
