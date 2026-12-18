import { NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { ServerChanges } from "./server-changes";
import { ServerLiveStore } from "./server-live.store";
import { ServersService } from "./servers.service";

function build(options: { agentDeleted: number }) {
  const tx = {
    dismissedDiscovery: { deleteMany: jest.fn(() => Promise.resolve({ count: 0 })) },
    server: { delete: jest.fn(() => Promise.resolve({})) },
    serverAgent: { deleteMany: jest.fn(() => Promise.resolve({ count: options.agentDeleted })) }
  };
  const prisma = {
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) => work(tx)),
    server: { findFirst: jest.fn(({ where }: { where: { id: string; userId: string } }) => Promise.resolve(where.userId === "u1" ? { agentId: "a1", id: where.id } : null)) }
  };
  const store = new ServerLiveStore();
  const forget = jest.spyOn(store, "forget");
  const forgetAgent = jest.spyOn(store, "forgetAgent");
  const service = new ServersService(new ServerChanges(), prisma as unknown as PrismaService, store);

  return { forget, forgetAgent, service, tx };
}

describe("ServersService.remove", () => {
  it("deletes the server and its agent when no account is left on it", async () => {
    const { forget, forgetAgent, service, tx } = build({ agentDeleted: 1 });

    await service.remove("u1", "s1");

    expect(tx.server.delete).toHaveBeenCalledWith({ where: { id: "s1" } });
    expect(tx.serverAgent.deleteMany).toHaveBeenCalledWith({ where: { id: "a1", servers: { none: {} } } });
    expect(forget).toHaveBeenCalledWith("s1");
    expect(forgetAgent).toHaveBeenCalledWith("a1");
  });

  it("keeps the agent and its counters while another account uses it", async () => {
    const { forget, forgetAgent, service } = build({ agentDeleted: 0 });

    await service.remove("u1", "s1");

    expect(forget).toHaveBeenCalledWith("s1");
    expect(forgetAgent).not.toHaveBeenCalled();
  });

  it("answers 404 for the server of another account and deletes nothing", async () => {
    const { service, tx } = build({ agentDeleted: 1 });

    await expect(service.remove("u2", "s1")).rejects.toThrow(NotFoundException);
    expect(tx.server.delete).not.toHaveBeenCalled();
  });
});
