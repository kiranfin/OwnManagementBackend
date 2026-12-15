import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { hashAgentToken } from "./agent-token";
import { AgentTokenGuard } from "./agent-token.guard";

function contextFor(request: object) {
  return { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
}

describe("AgentTokenGuard", () => {
  const findUnique = jest.fn();
  const guard = new AgentTokenGuard({ server: { findUnique } } as unknown as PrismaService);

  beforeEach(() => findUnique.mockReset());

  it("looks the server up by the hash of the token and attaches it", async () => {
    findUnique.mockResolvedValue({ id: "s1", name: "Home" });
    const request: { headers: { authorization: string }; agentServer?: unknown } = { headers: { authorization: "Bearer secret-token" } };

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);

    expect(findUnique).toHaveBeenCalledWith({ select: { id: true, name: true }, where: { agentTokenHash: hashAgentToken("secret-token") } });
    expect(request.agentServer).toEqual({ id: "s1", name: "Home" });
  });

  it("rejects a missing header and an unknown token", async () => {
    await expect(guard.canActivate(contextFor({ headers: {} }))).rejects.toBeInstanceOf(UnauthorizedException);

    findUnique.mockResolvedValue(null);
    await expect(guard.canActivate(contextFor({ headers: { authorization: "Bearer nope" } }))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
