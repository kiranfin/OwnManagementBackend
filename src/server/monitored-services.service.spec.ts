import { MonitoredServicesService } from "./monitored-services.service";
import { AgentCommandsService } from "./agent-commands.service";
import { AgentIngestService } from "./agent-ingest.service";
import { ServerChanges } from "./server-changes";
import { PrismaService } from "../prisma/prisma.service";
import { HealthResultDto } from "./dto/agent.dto";

const SERVER = { agentVersion: "1.4.0", id: "s1", name: "oracle" };

type PendingCheck = { finish: (result: HealthResultDto) => void };

/** The service with an agent that answers only when the test lets it, so "the answer does not wait for the check" can be seen. */
function setup() {
  const pending: PendingCheck = { finish: () => undefined };
  const created = { enabled: true, expect: "2xx", id: "b1", kind: "minecraft", name: "Survival", options: null, serverId: "s1", sortOrder: 1, source: "discovered", target: "mc.example.com:25565", timeoutMs: 5000 };
  const prisma = {
    $transaction: jest.fn(() => Promise.resolve([created])),
    monitoredService: { create: jest.fn(() => created), findFirst: jest.fn(() => Promise.resolve(null)), findMany: jest.fn(() => Promise.resolve([])) },
    server: { findFirst: jest.fn(() => Promise.resolve(SERVER)), findUnique: jest.fn(() => Promise.resolve({ lastSeenAt: new Date() })) }
  };
  const commands = {
    request: jest.fn(() => new Promise<HealthResultDto>((resolve) => (pending.finish = resolve)))
  };
  const ingest = { recordChecks: jest.fn(() => Promise.resolve()) };
  const changes = new ServerChanges();
  const notify = jest.spyOn(changes, "notify");
  const service = new MonitoredServicesService(changes, commands as unknown as AgentCommandsService, ingest as unknown as AgentIngestService, prisma as unknown as PrismaService);
  jest.spyOn(service as unknown as { toViews: () => Promise<unknown[]> }, "toViews").mockResolvedValue([]);
  return { commands, ingest, notify, pending, service };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe("MonitoredServicesService first checks", () => {
  it("answers before the agent has checked the new backends and pushes when the check is done", async () => {
    const { ingest, notify, pending, service } = setup();

    await service.createMany("u1", { items: [{ kind: "minecraft", name: "Survival", target: "mc.example.com:25565" }], serverId: "s1" });

    expect(notify).toHaveBeenCalledTimes(1);
    expect(ingest.recordChecks).not.toHaveBeenCalled();

    pending.finish({ ok: true, slow: false });
    await flush();

    expect(ingest.recordChecks).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("logs a failing background check instead of throwing it into the request", async () => {
    const { commands, notify, service } = setup();
    commands.request.mockRejectedValueOnce(new Error("Agent antwortet nicht"));

    await expect(service.createMany("u1", { items: [{ kind: "minecraft", name: "Survival", target: "mc.example.com:25565" }], serverId: "s1" })).resolves.toEqual([]);
    await flush();

    expect(notify).toHaveBeenCalledTimes(2);
  });
});
