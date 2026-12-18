import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { AgentBundleService } from "./agent-bundle.service";
import { AgentCommandsService } from "./agent-commands.service";
import { AgentIngestService } from "./agent-ingest.service";
import { AgentReportDto, CheckReportDto } from "./dto/agent.dto";
import { ServerChanges } from "./server-changes";
import { ServerConnectService } from "./server-connect.service";
import { ServerLiveStore } from "./server-live.store";

const server = { connectCodeId: "c1", id: "s1", name: "Home", userId: "u1" };
const other = { connectCodeId: null, id: "s2", name: "Box", userId: "u2" };
const agent = { agentId: "a1", servers: [server] };
const sharedAgent = { agentId: "a1", servers: [server, other] };

type StoredService = { id: string; kind: string; target: string; options: unknown; expect: string; timeoutMs: number };

function build(options: { trafficMonth?: string | null; knownServiceIds?: string[]; services?: StoredService[]; serverIds?: string[] } = {}) {
  const prisma = {
    $transaction: jest.fn((operations: unknown[]) => Promise.resolve(operations)),
    monitoredService: {
      findMany: jest.fn(({ select }: { select: Record<string, boolean> }) =>
        Promise.resolve(select.target ? (options.services ?? []) : (options.knownServiceIds ?? []).map((id) => ({ id })))
      )
    },
    server: {
      findMany: jest.fn(() => Promise.resolve((options.serverIds ?? ["s1"]).map((id) => ({ id, trafficMonth: options.trafficMonth ?? null })))),
      update: jest.fn((args: unknown) => args)
    },
    serverSample: { upsert: jest.fn((args: unknown) => args) },
    serviceCheck: { createMany: jest.fn((args: unknown) => args) },
    serviceUptimeDay: { upsert: jest.fn((args: unknown) => args) }
  };
  const commands = { complete: jest.fn() };
  const connect = { firstReport: jest.fn(() => Promise.resolve()) };
  const changes = new ServerChanges();
  const changed = jest.fn();
  changes.subscribe(changed);
  const bundle = { latestVersion: () => "1.0.0" };
  const config = { getOrThrow: () => "UTC" };
  const store = new ServerLiveStore();
  const service = new AgentIngestService(
    bundle as unknown as AgentBundleService,
    commands as unknown as AgentCommandsService,
    changes,
    config as unknown as ConfigService,
    connect as unknown as ServerConnectService,
    prisma as unknown as PrismaService,
    store
  );

  return { changed, commands, connect, prisma, service, store };
}

const info = { cpuCount: 2, hostname: "home" };
const report = (overrides: Partial<AgentReportDto> = {}): AgentReportDto => ({ checks: [], info, stats: {}, version: "1.0.0", ...overrides });

function check(serviceId: string, checkedAt: Date, overrides: Partial<CheckReportDto> = {}): CheckReportDto {
  return { checkedAt: checkedAt.toISOString(), ok: true, serviceId, slow: false, ...overrides };
}

describe("AgentIngestService", () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date("2026-12-16T12:00:10Z")));
  afterEach(() => jest.useRealTimers());

  it("keeps the live values and writes one sample per minute, averaged over its reports", async () => {
    const { prisma, service, store } = build();

    await service.handleReport(agent, report({ stats: { cpu: 10, memory: { availableBytes: 50, totalBytes: 100 } } }));
    jest.setSystemTime(new Date("2026-12-16T12:00:25Z"));
    await service.handleReport(agent, report({ stats: { cpu: 30 } }));

    expect(store.getLive("s1")).toMatchObject({ cpu: 30, memTotal: null });
    const lastSample = prisma.serverSample.upsert.mock.calls.at(-1)?.[0] as { where: unknown; update: { cpu: number; memUsed: number } };
    expect(lastSample.where).toEqual({ serverId_at: { at: new Date("2026-12-16T12:00:00Z"), serverId: "s1" } });
    expect(lastSample.update).toMatchObject({ cpu: 20, memUsed: 50 });
  });

  it("marks the first report of a connected agent and tells the live push about the change", async () => {
    const { changed, connect, service } = build();

    await service.handleReport(agent, report());

    expect(connect.firstReport).toHaveBeenCalledWith(server);
    expect(changed).toHaveBeenCalledWith("u1");
  });

  it("turns counters into rates and traffic, and skips the interval after a reboot", async () => {
    const { prisma, service, store } = build({ trafficMonth: "2026-12" });

    await service.handleReport(agent, report({ stats: { net: { rxBytes: 1000, txBytes: 100 } } }));
    jest.setSystemTime(new Date("2026-12-16T12:00:20Z"));
    await service.handleReport(agent, report({ stats: { net: { rxBytes: 3000, txBytes: 300 } } }));

    expect(store.getLive("s1")).toMatchObject({ netIn: 200, netOut: 20 });
    expect(prisma.server.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ trafficInBytes: { increment: BigInt(2000) }, trafficOutBytes: { increment: BigInt(200) } }) })
    );

    jest.setSystemTime(new Date("2026-12-16T12:00:35Z"));
    await service.handleReport(agent, report({ stats: { net: { rxBytes: 50, txBytes: 10 } } }));

    expect(store.getLive("s1")).toMatchObject({ netIn: null, netOut: null });
    expect(prisma.server.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ trafficInBytes: { increment: BigInt(0) } }) })
    );
  });

  it("restarts the traffic counters when a new month began", async () => {
    const { prisma, service } = build({ trafficMonth: "2026-11" });

    await service.handleReport(agent, report({ stats: { net: { rxBytes: 1000, txBytes: 100 } } }));

    expect(prisma.server.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ trafficInBytes: BigInt(0), trafficMonth: "2026-12", trafficOutBytes: BigInt(0) }) })
    );
  });

  it("stores checks of its own services only, and counts them into the day totals", async () => {
    const { prisma, service } = build({ knownServiceIds: ["mine"] });
    const now = new Date();

    await service.handleReport(
      agent,
      report({ checks: [check("mine", now), check("mine", now, { ok: false, reason: "refused" }), check("foreign", now)] })
    );

    const created = prisma.serviceCheck.createMany.mock.calls[0][0] as { data: { serviceId: string }[] };
    expect(created.data.map((row) => row.serviceId)).toEqual(["mine", "mine"]);
    expect(prisma.serviceUptimeDay.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.serviceUptimeDay.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ checks: 2, okChecks: 1, serviceId: "mine" }) })
    );
  });

  it("drops checks that are too old or from the future", async () => {
    const { prisma, service } = build({ knownServiceIds: ["mine"] });

    await service.handleReport(
      agent,
      report({ checks: [check("mine", new Date(Date.now() - 2 * 60 * 60 * 1000)), check("mine", new Date(Date.now() + 10 * 60 * 1000))] })
    );

    expect(prisma.serviceCheck.createMany).not.toHaveBeenCalled();
  });

  it("hands command answers to the queue and stores the scan with server prefixed keys", async () => {
    const { commands, service, store } = build();
    const scan = { key: "port:4100", name: "tt", port: 4100, suggestedUrl: "http://127.0.0.1:4100/health", via: "process" as const };

    await service.handleReport(agent, report({ discovered: [scan], results: [{ commandId: "c1", result: { ok: true, slow: false } }] }));

    expect(commands.complete).toHaveBeenCalledWith("a1", "c1", { ok: true, slow: false });
    expect(store.getScan("s1")?.[0]).toMatchObject({ key: "s1:port:4100", name: "tt", nameSource: "path", port: 4100 });
  });

  it("keeps the name source of a new agent and marks the port fallback of an old one", async () => {
    const { service, store } = build();
    const scan = { key: "port:4100", name: "TT Tracker", nameSource: "systemd" as const, port: 4100, suggestedUrl: "http://127.0.0.1:4100/health", via: "process" as const };
    const old = { key: "port:4200", name: "Dienst auf Port 4200", port: 4200, suggestedUrl: "http://127.0.0.1:4200/", via: "process" as const };

    await service.handleReport(agent, report({ discovered: [scan, old] }));

    expect(store.getScan("s1")?.map((entry) => entry.nameSource)).toEqual(["systemd", "port"]);
  });

  it("stores the details of a check and leaves them empty for an old agent", async () => {
    const { prisma, service } = build({ knownServiceIds: ["mine"] });
    const now = new Date();
    const details = { players: { max: 20, online: 2, sample: ["Alex"] }, version: "Paper 1.20" };

    await service.handleReport(agent, report({ checks: [check("mine", now, { details }), check("mine", now)] }));

    const created = prisma.serviceCheck.createMany.mock.calls[0][0] as { data: { details: unknown }[] };
    expect(created.data.map((row) => row.details)).toEqual([details, undefined]);
  });

  it("keeps kind, target and details of a find, and treats an old agent's find as a web address", async () => {
    const { service, store } = build();
    const minecraft = {
      details: { players: { max: 20, online: 1, sample: [] } },
      key: "port:25565",
      kind: "minecraft" as const,
      name: "Survival",
      port: 25565,
      suggestedTarget: "127.0.0.1:25565",
      suggestedUrl: "127.0.0.1:25565",
      via: "process" as const
    };
    const old = { key: "port:4100", name: "tt", port: 4100, suggestedUrl: "http://127.0.0.1:4100/health", via: "process" as const };
    const container = { key: "docker:worker", kind: "docker" as const, name: "worker", suggestedTarget: "worker", suggestedUrl: "worker", via: "docker" as const };

    await service.handleReport(agent, report({ discovered: [minecraft, old, container] }));

    expect(store.getScan("s1")).toMatchObject([
      { details: { players: { online: 1 } }, kind: "minecraft", suggestedTarget: "127.0.0.1:25565" },
      { details: null, kind: "http", suggestedTarget: "http://127.0.0.1:4100/health" },
      { kind: "docker", port: null, suggestedTarget: "worker" }
    ]);
  });

  it("tells an agent what to check, and spares one before 1.4.0 the kinds it does not know", async () => {
    const services: StoredService[] = [
      { expect: "2xx", id: "web", kind: "http", options: { followRedirects: true, certWarnDays: 7 }, target: "https://example.com", timeoutMs: 5000 },
      { expect: "2xx", id: "mc", kind: "minecraft", options: null, target: "127.0.0.1:25565", timeoutMs: 5000 }
    ];
    const { service } = build({ services });

    const current = await service.handleReport(agent, report({ version: "1.4.0" }));
    expect(current.services).toEqual([
      { expect: "2xx", healthUrl: "https://example.com", id: "web", kind: "http", options: { followRedirects: true }, target: "https://example.com", timeoutMs: 5000 },
      { expect: "2xx", healthUrl: "127.0.0.1:25565", id: "mc", kind: "minecraft", options: null, target: "127.0.0.1:25565", timeoutMs: 5000 }
    ]);

    const old = await service.handleReport(agent, report({ version: "1.3.0" }));
    expect(old.services.map((entry) => entry.id)).toEqual(["web"]);
  });

  it("fans one report out to every server of the agent, with one rate and one sample average", async () => {
    const { changed, connect, prisma, service, store } = build({ serverIds: ["s1", "s2"], trafficMonth: "2026-12" });

    await service.handleReport(sharedAgent, report({ stats: { cpu: 40, net: { rxBytes: 1000, txBytes: 100 } } }));
    jest.setSystemTime(new Date("2026-12-16T12:00:20Z"));
    await service.handleReport(sharedAgent, report({ stats: { cpu: 60, net: { rxBytes: 3000, txBytes: 300 } } }));

    expect(store.getLive("s1")).toMatchObject({ cpu: 60, netIn: 200 });
    expect(store.getLive("s2")).toEqual(store.getLive("s1"));
    const samples = prisma.serverSample.upsert.mock.calls.slice(-2).map(([args]) => args as { create: { serverId: string; cpu: number } });
    expect(samples.map((sample) => [sample.create.serverId, sample.create.cpu])).toEqual([["s1", 50], ["s2", 50]]);
    expect(prisma.server.update.mock.calls.slice(-2).map(([args]) => (args as { where: { id: string } }).where.id)).toEqual(["s1", "s2"]);
    expect(connect.firstReport).toHaveBeenCalledWith(other);
    expect(changed).toHaveBeenCalledWith("u1");
    expect(changed).toHaveBeenCalledWith("u2");
  });

  it("stores the scan once per server with that server's key prefix, and asks for the services of all servers", async () => {
    const { prisma, service, store } = build({ serverIds: ["s1", "s2"] });
    const scan = { key: "port:4100", name: "tt", port: 4100, suggestedUrl: "http://127.0.0.1:4100/health", via: "process" as const };

    await service.handleReport(sharedAgent, report({ discovered: [scan] }));

    expect(store.getScan("s1")?.[0].key).toBe("s1:port:4100");
    expect(store.getScan("s2")?.[0].key).toBe("s2:port:4100");
    expect(prisma.monitoredService.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { enabled: true, serverId: { in: ["s1", "s2"] } } }));
  });

  it("only accepts checks of services that belong to the servers of the reporting agent", async () => {
    const { prisma, service } = build({ knownServiceIds: [] });

    await service.handleReport(agent, report({ checks: [check("of-another-agent", new Date())] }));

    expect(prisma.monitoredService.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["of-another-agent"] }, serverId: { in: ["s1"] } } }));
    expect(prisma.serviceCheck.createMany).not.toHaveBeenCalled();
  });
});
