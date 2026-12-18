import { ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { hashAgentToken } from "./agent-token";
import { AgentTokenGuard } from "./agent-token.guard";

function contextFor(request: object) {
  return { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
}

describe("AgentTokenGuard", () => {
  const findUnique = jest.fn();
  const guard = new AgentTokenGuard({ serverAgent: { findUnique } } as unknown as PrismaService);

  beforeEach(() => findUnique.mockReset());

  it("looks the agent up by the hash of the token and attaches it with all its servers", async () => {
    const servers = [
      { connectCodeId: "c1", id: "s1", name: "Home", userId: "u1" },
      { connectCodeId: null, id: "s2", name: "Box", userId: "u2" }
    ];
    findUnique.mockResolvedValue({ id: "a1", servers });
    const request: { headers: { authorization: string }; agentIdentity?: unknown } = { headers: { authorization: "Bearer secret-token" } };

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);

    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { tokenHash: hashAgentToken("secret-token") } }));
    expect(request.agentIdentity).toEqual({ agentId: "a1", servers });
  });

  it("rejects a missing header, an unknown token and an agent without servers", async () => {
    await expect(guard.canActivate(contextFor({ headers: {} }))).rejects.toBeInstanceOf(UnauthorizedException);

    findUnique.mockResolvedValue(null);
    await expect(guard.canActivate(contextFor({ headers: { authorization: "Bearer nope" } }))).rejects.toBeInstanceOf(UnauthorizedException);

    findUnique.mockResolvedValue({ id: "a1", servers: [] });
    await expect(guard.canActivate(contextFor({ headers: { authorization: "Bearer orphan" } }))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
