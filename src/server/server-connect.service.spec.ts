import { BadRequestException, ConflictException, GoneException, NotFoundException } from "@nestjs/common";
import { ServerConnectCode } from "@prisma/client";
import { LiveHubService, LiveSocket } from "../live/live-hub.service";
import { PrismaService } from "../prisma/prisma.service";
import { AgentCommandsService } from "./agent-commands.service";
import { hashAgentToken } from "./agent-token";
import { hashConnectCode } from "./connect-code";
import { EnrollDto } from "./dto/connect.dto";
import { ServerChanges } from "./server-changes";
import { ServerConnectService } from "./server-connect.service";
import { ServerLiveStore } from "./server-live.store";

const NOW = new Date("2026-12-17T12:00:00Z");
const BASE_URL = "https://om.example.com";

function codeRow(overrides: Partial<ServerConnectCode> = {}): ServerConnectCode {
  return {
    address: "203.0.113.7",
    codeHash: hashConnectCode("7KQ4MZ2P"),
    createdAt: NOW,
    expiresAt: new Date(NOW.getTime() + 30 * 60 * 1000),
    failReason: null,
    id: "c1",
    maxUses: 1,
    name: "kiranfin",
    resolved: ["203.0.113.7"],
    serverId: null,
    stage: "open",
    userId: "u1",
    uses: 0,
    ...overrides
  };
}

const dto = (overrides: Partial<EnrollDto> = {}): EnrollDto => ({
  code: "7kq4-mz2p",
  hints: { model: "vServer", vendor: "Hetzner" },
  info: { hostname: "ignored-host" },
  machineId: "machine-1",
  ...overrides
});

type Agent = { id: string };
type BuildOptions = {
  code?: ServerConnectCode | null;
  claimed?: number;
  moved?: number;
  /** The agent the existing token belongs to. */
  agentByToken?: Agent | null;
  /** The agent of the same machine that already has a server of the account. */
  agentByMachine?: Agent | null;
  /** The account's server on the found agent. */
  ownServer?: { id: string; name: string } | null;
  /** Agent a bound server sits on before the reconnect. */
  previousAgentId?: string;
  agentDeleted?: number;
  servers?: { color: string; short: string; sortOrder: number; userId?: string }[];
};

function build(options: BuildOptions = {}) {
  const tx = {
    server: {
      create: jest.fn((args: { data: Record<string, unknown> }) => Promise.resolve({ id: "new", name: args.data.name as string })),
      findFirst: jest.fn(() => Promise.resolve(options.ownServer ?? null)),
      findMany: jest.fn(() => Promise.resolve((options.servers ?? []).map((entry) => ({ userId: "u1", ...entry })))),
      findUnique: jest.fn(() => Promise.resolve({ agentId: options.previousAgentId ?? "a-old" })),
      update: jest.fn((args: { where: { id: string } }) => Promise.resolve({ id: args.where.id, name: "Existing" }))
    },
    serverAgent: {
      create: jest.fn((args: { data: Record<string, unknown> }) => Promise.resolve({ id: "a-new", ...args.data })),
      deleteMany: jest.fn(() => Promise.resolve({ count: options.agentDeleted ?? 0 })),
      findFirst: jest.fn(() => Promise.resolve(options.agentByMachine ?? null)),
      findUnique: jest.fn(() => Promise.resolve(options.agentByToken ?? null)),
      update: jest.fn((args: { where: { id: string }; data: Record<string, unknown> }) => Promise.resolve({ id: args.where.id, ...args.data }))
    },
    serverConnectCode: { updateMany: jest.fn(() => Promise.resolve({ count: options.claimed ?? 1 })) }
  };
  const prisma = {
    $transaction: jest.fn((work: unknown) => (typeof work === "function" ? (work as (client: typeof tx) => Promise<unknown>)(tx) : Promise.all(work as Promise<unknown>[]))),
    server: { findFirst: jest.fn((): Promise<{ address: string | null; name: string } | null> => Promise.resolve({ address: "10.0.0.5", name: "Home" })) },
    serverConnectCode: {
      create: jest.fn((args: { data: Record<string, unknown> }) => Promise.resolve({ id: "c9", ...args.data })),
      deleteMany: jest.fn(() => Promise.resolve({ count: 1 })),
      findFirst: jest.fn((): Promise<unknown> => Promise.resolve(null)),
      findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
      findUnique: jest.fn(() => Promise.resolve(options.code === undefined ? codeRow() : options.code)),
      updateMany: jest.fn(() => Promise.resolve({ count: options.moved ?? 1 }))
    }
  };
  const hub = new LiveHubService();
  const events: unknown[] = [];
  const socket: LiveSocket = { readyState: 1, send: (data) => void events.push(JSON.parse(data)) };
  hub.add("u1", socket);
  const changes = new ServerChanges();
  const changed = jest.fn();
  changes.subscribe(changed);
  const commands = { request: jest.fn(() => Promise.resolve(null)) };
  const store = new ServerLiveStore();
  const forgetAgent = jest.spyOn(store, "forgetAgent");
  const service = new ServerConnectService(changes, commands as unknown as AgentCommandsService, hub, prisma as unknown as PrismaService, store);

  return { changed, commands, events, forgetAgent, prisma, service, tx };
}

describe("ServerConnectService", () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }).setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("createCode", () => {
    it("makes a one hour single use command for the entered name and address and replaces the one with the same name", async () => {
      const { changed, prisma, service } = build();

      const answer = await service.createCode("u1", BASE_URL, { address: " 203.0.113.7 ", name: " kiranfin " });

      expect(changed).toHaveBeenCalledWith("u1");
      expect(prisma.serverConnectCode.deleteMany).toHaveBeenCalledWith({ where: { name: { equals: "kiranfin", mode: "insensitive" }, serverId: null, userId: "u1" } });
      expect(prisma.serverConnectCode.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          address: "203.0.113.7",
          expiresAt: new Date("2026-12-17T13:00:00Z"),
          maxUses: 1,
          name: "kiranfin",
          resolved: ["203.0.113.7"],
          serverId: undefined,
          userId: "u1"
        }) as unknown
      });
      expect(answer.connectId).toBe("c9");
      expect(answer.code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
      expect(answer.command).toBe(`curl -fsSL ${BASE_URL}/api/agent/i/${answer.code.replace("-", "")} | sudo bash`);
      expect(answer.expiresAt).toBe("2026-12-17T13:00:00.000Z");
    });

    it("refuses a missing name and an address that is no IP or domain", async () => {
      const { prisma, service } = build();

      await expect(service.createCode("u1", BASE_URL, { address: "203.0.113.7", name: "  " })).rejects.toThrow(BadRequestException);
      await expect(service.createCode("u1", BASE_URL, { address: "https://x.de/path", name: "x" })).rejects.toThrow(BadRequestException);
      expect(prisma.serverConnectCode.create).not.toHaveBeenCalled();
    });

    it("binds the code to one of the user's servers and takes its name and address", async () => {
      const { prisma, service } = build();

      await service.createCode("u1", BASE_URL, { serverId: "s1" });

      expect(prisma.server.findFirst).toHaveBeenCalledWith({ select: { address: true, name: true }, where: { id: "s1", userId: "u1" } });
      expect(prisma.serverConnectCode.deleteMany).toHaveBeenCalledWith({ where: { serverId: "s1", userId: "u1" } });
      expect(prisma.serverConnectCode.create).toHaveBeenCalledWith({ data: expect.objectContaining({ address: "10.0.0.5", maxUses: 1, name: "Home", resolved: [], serverId: "s1" }) as unknown });
    });

    it("answers 404 for a server of someone else", async () => {
      const { prisma, service } = build();
      prisma.server.findFirst.mockResolvedValueOnce(null);

      await expect(service.createCode("u1", BASE_URL, { serverId: "foreign" })).rejects.toThrow(NotFoundException);
      expect(prisma.serverConnectCode.create).not.toHaveBeenCalled();
    });
  });

  describe("status and pending", () => {
    it("tells the stage, the readable reason and what connected", async () => {
      const { prisma, service } = build();
      prisma.serverConnectCode.findFirst.mockResolvedValue({ enrolled: [{ id: "s1", name: "kiranfin" }], expiresAt: NOW, failReason: "no_systemd", stage: "failed" });

      await expect(service.status("u1", "c1")).resolves.toEqual({
        addressMatch: null,
        expiresAt: NOW.toISOString(),
        failReason: "Kein systemd gefunden",
        servers: [{ id: "s1", name: "kiranfin" }],
        stage: "failed"
      });
      expect(prisma.serverConnectCode.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c1", userId: "u1" } }));
    });

    it("answers 404 for the code of someone else", async () => {
      const { prisma, service } = build();
      prisma.serverConnectCode.findFirst.mockResolvedValue(null);

      await expect(service.status("u2", "c1")).rejects.toThrow(NotFoundException);
    });

    it("lists only live commands that no server used yet", async () => {
      const { prisma, service } = build();
      prisma.serverConnectCode.findMany.mockResolvedValue([{ address: "203.0.113.7", expiresAt: NOW, id: "c1", name: "kiranfin", stage: "started" }]);

      await expect(service.pending("u1")).resolves.toEqual([{ address: "203.0.113.7", connectId: "c1", expiresAt: NOW.toISOString(), name: "kiranfin", stage: "started" }]);
      expect(prisma.serverConnectCode.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { expiresAt: { gt: NOW }, serverId: null, stage: { in: ["open", "started", "failed"] }, userId: "u1" } })
      );
    });
  });

  describe("cancel", () => {
    it.each(["open", "started"])("deletes a %s command of the user and tells the overview", async (stage) => {
      const { changed, prisma, service } = build();
      prisma.serverConnectCode.findFirst.mockResolvedValue({ stage });

      await service.cancel("u1", "c1");

      expect(prisma.serverConnectCode.deleteMany).toHaveBeenCalledWith({ where: { id: "c1", stage: { in: ["open", "started", "failed"] }, userId: "u1" } });
      expect(changed).toHaveBeenCalledWith("u1");
    });

    it("refuses a command whose server exists already", async () => {
      const { changed, prisma, service } = build();
      prisma.serverConnectCode.findFirst.mockResolvedValue({ stage: "enrolled" });
      prisma.serverConnectCode.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.cancel("u1", "c1")).rejects.toThrow(ConflictException);
      expect(changed).not.toHaveBeenCalled();
    });

    it("answers 404 for the command of someone else", async () => {
      const { changed, prisma, service } = build();
      prisma.serverConnectCode.findFirst.mockResolvedValue(null);

      await expect(service.cancel("u2", "c1")).rejects.toThrow(NotFoundException);
      expect(prisma.serverConnectCode.findFirst).toHaveBeenCalledWith({ select: { stage: true }, where: { id: "c1", userId: "u2" } });
      expect(prisma.serverConnectCode.deleteMany).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();
    });
  });

  describe("scriptFetched", () => {
    it("is true for a live code, moves it to started and tells the app", async () => {
      const { events, prisma, service } = build();

      await expect(service.scriptFetched("7KQ4-MZ2P")).resolves.toBe(true);

      expect(prisma.serverConnectCode.updateMany).toHaveBeenCalledWith({ data: { failReason: null, stage: "started" }, where: { id: "c1", stage: "open" } });
      expect(events).toEqual([{ addressMatch: null, connectId: "c1", failReason: null, server: null, stage: "started", type: "connect.progress" }]);
    });

    it("is false for unknown, malformed, expired and used up codes and moves nothing", async () => {
      await expect(build({ code: null }).service.scriptFetched("7KQ4MZ2P")).resolves.toBe(false);
      await expect(build().service.scriptFetched("not a code; rm -rf /")).resolves.toBe(false);
      await expect(build({ code: codeRow({ expiresAt: new Date(NOW.getTime() - 1) }) }).service.scriptFetched("7KQ4MZ2P")).resolves.toBe(false);

      const used = build({ code: codeRow({ uses: 1 }) });
      await expect(used.service.scriptFetched("7KQ4MZ2P")).resolves.toBe(false);
      expect(used.prisma.serverConnectCode.updateMany).not.toHaveBeenCalled();
    });

    it("does not send an enrolled code back to started", async () => {
      const { events, prisma, service } = build({ code: codeRow({ stage: "enrolled" }) });

      await service.scriptFetched("7KQ4MZ2P");

      expect(prisma.serverConnectCode.updateMany).not.toHaveBeenCalled();
      expect(events).toEqual([]);
    });

    it("stays quiet when something else moved the code first", async () => {
      const { events, service } = build({ moved: 0 });

      await service.scriptFetched("7KQ4MZ2P");

      expect(events).toEqual([]);
    });
  });

  describe("scriptFailed", () => {
    it("stores the reason key and pushes the readable text", async () => {
      const { events, prisma, service } = build({ code: codeRow({ stage: "started" }) });

      await service.scriptFailed("7KQ4MZ2P", "no_systemd");

      expect(prisma.serverConnectCode.updateMany).toHaveBeenCalledWith({ data: { failReason: "no_systemd", stage: "failed" }, where: { id: "c1", stage: "started" } });
      expect(events).toEqual([expect.objectContaining({ failReason: "Kein systemd gefunden", stage: "failed" })]);
    });

    it("shows a generic text for a reason it does not know", async () => {
      const { events, service } = build();

      await service.scriptFailed("7KQ4MZ2P", "something new");

      expect(events).toEqual([expect.objectContaining({ failReason: "Die Installation ist fehlgeschlagen" })]);
    });

    it("ignores a code that is unknown or used up, and an agent that already enrolled", async () => {
      const unknown = build({ code: null });
      await unknown.service.scriptFailed("7KQ4MZ2P", "no_root");
      const enrolled = build({ code: codeRow({ stage: "enrolled" }) });
      await enrolled.service.scriptFailed("7KQ4MZ2P", "no_root");

      expect(unknown.prisma.serverConnectCode.updateMany).not.toHaveBeenCalled();
      expect(enrolled.prisma.serverConnectCode.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("firstReport", () => {
    const server = { connectCodeId: "c1", id: "s1", name: "kiranfin", userId: "u1" };

    it("moves an enrolled code to reporting once and tells the app", async () => {
      const { events, prisma, service } = build();

      await service.firstReport(server);

      expect(prisma.serverConnectCode.updateMany).toHaveBeenCalledWith({ data: { stage: "reporting" }, where: { id: "c1", stage: "enrolled" } });
      expect(events).toEqual([expect.objectContaining({ server: { id: "s1", name: "kiranfin" }, stage: "reporting" })]);
    });

    it("says nothing for the reports after the first one, or for a server without a code", async () => {
      const later = build({ moved: 0 });
      await later.service.firstReport(server);
      const none = build();
      await none.service.firstReport({ ...server, connectCodeId: null });

      expect(later.events).toEqual([]);
      expect(none.prisma.serverConnectCode.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("enroll", () => {
    it("creates agent and server with the entered name and address, tells the app and asks for a scan", async () => {
      const { changed, commands, events, service, tx } = build({ servers: [{ color: "blue", short: "KI", sortOrder: 3 }] });

      const answer = await service.enroll(dto(), "203.0.113.7");

      expect(answer).toEqual({ name: "kiranfin", serverId: "new", token: expect.any(String) as string });
      expect(answer.token).toHaveLength(43);
      expect(tx.serverAgent.create).toHaveBeenCalledWith({ data: { machineIdHash: hashAgentToken("machine-1"), tokenHash: hashAgentToken(answer.token) } });
      expect(tx.server.create).toHaveBeenCalledWith({
        data: {
          address: "203.0.113.7",
          agentId: "a-new",
          color: "teal",
          connectCodeId: "c1",
          name: "kiranfin",
          provider: "Hetzner",
          short: "KIR",
          sortOrder: 4,
          userId: "u1"
        }
      });
      expect(events).toEqual([
        { addressMatch: { from: "203.0.113.7", matches: true }, connectId: "c1", failReason: null, server: { id: "new", name: "kiranfin" }, stage: "enrolled", type: "connect.progress" }
      ]);
      expect(changed).toHaveBeenCalledWith("u1");
      expect(commands.request).toHaveBeenCalledWith({ agentId: "a-new", name: "kiranfin" }, { type: "discover" });
    });

    it("reports another source address as a hint and keeps it for polling", async () => {
      const { events, prisma, service } = build();

      await service.enroll(dto(), "::ffff:198.51.100.4");
      prisma.serverConnectCode.findFirst.mockResolvedValue({ enrolled: [], expiresAt: NOW, failReason: null, stage: "enrolled" });

      expect(events).toEqual([expect.objectContaining({ addressMatch: { from: "198.51.100.4", matches: false } })]);
      await expect(service.status("u1", "c1")).resolves.toMatchObject({ addressMatch: { from: "198.51.100.4", matches: false } });
    });

    it("has nothing to compare for a home network address", async () => {
      const { events, service } = build({ code: codeRow({ address: "192.168.1.5", resolved: ["192.168.1.5"] }) });

      await service.enroll(dto(), "198.51.100.4");

      expect(events).toEqual([expect.objectContaining({ addressMatch: null })]);
    });

    it("reconnects the account's server of the same machine instead of adding a second one", async () => {
      const { service, tx } = build({ agentByMachine: { id: "a7" }, ownServer: { id: "s7", name: "Home" } });

      const answer = await service.enroll(dto());

      expect(answer).toMatchObject({ serverId: "s7" });
      expect(tx.serverAgent.findFirst).toHaveBeenCalledWith({ where: { machineIdHash: hashAgentToken("machine-1"), servers: { some: { userId: "u1" } } } });
      expect(tx.serverAgent.create).not.toHaveBeenCalled();
      expect(tx.server.create).not.toHaveBeenCalled();
      expect(tx.serverAgent.update).toHaveBeenCalledWith({ data: { machineIdHash: hashAgentToken("machine-1"), tokenHash: hashAgentToken(answer.token) }, where: { id: "a7" } });
      expect(tx.server.update).toHaveBeenCalledWith({ data: { connectCodeId: "c1" }, where: { id: "s7" } });
    });

    it("links a second account to the agent whose token the script knows, with a server of its own", async () => {
      const { changed, commands, service, tx } = build({ agentByToken: { id: "a1" }, servers: [{ color: "blue", short: "AA", sortOrder: 0, userId: "u1" }, { color: "teal", short: "BB", sortOrder: 0, userId: "u2" }] });

      const answer = await service.enroll(dto({ existingToken: "old-token" }));

      expect(tx.serverAgent.findUnique).toHaveBeenCalledWith({ where: { tokenHash: hashAgentToken("old-token") } });
      expect(tx.serverAgent.create).not.toHaveBeenCalled();
      expect(tx.serverAgent.update).toHaveBeenCalledWith({ data: { machineIdHash: hashAgentToken("machine-1"), tokenHash: hashAgentToken(answer.token) }, where: { id: "a1" } });
      expect(tx.server.create).toHaveBeenCalledWith({ data: expect.objectContaining({ agentId: "a1", userId: "u1" }) as unknown });
      expect(commands.request).toHaveBeenCalledWith({ agentId: "a1", name: "kiranfin" }, { type: "discover" });
      expect(changed).toHaveBeenCalledWith("u1");
      expect(changed).toHaveBeenCalledWith("u2");
    });

    it("does not link to an agent by machine id alone, only to one the account already has a server on", async () => {
      const { service, tx } = build({ agentByToken: null });

      await service.enroll(dto({ existingToken: "wrong-token" }));

      expect(tx.serverAgent.findFirst).toHaveBeenCalledWith({ where: expect.objectContaining({ servers: { some: { userId: "u1" } } }) as unknown });
      expect(tx.serverAgent.create).toHaveBeenCalledTimes(1);
      expect(tx.server.create).toHaveBeenCalledWith({ data: expect.objectContaining({ agentId: "a-new" }) as unknown });
    });

    it("gives a bound code's server the agent and leaves its name alone", async () => {
      const { service, tx } = build({ code: codeRow({ serverId: "s1" }), previousAgentId: "a1", agentByMachine: { id: "a1" } });

      await service.enroll(dto());

      expect(tx.server.create).not.toHaveBeenCalled();
      expect(tx.server.update).toHaveBeenCalledWith({ data: { agentId: "a1", connectCodeId: "c1" }, where: { id: "s1" } });
      expect(tx.serverAgent.deleteMany).not.toHaveBeenCalled();
    });

    it("moves a bound server off its dead agent and removes that agent when nothing else uses it", async () => {
      const { forgetAgent, service, tx } = build({ agentDeleted: 1, code: codeRow({ serverId: "s1" }), previousAgentId: "dead" });

      await service.enroll(dto());

      expect(tx.server.update).toHaveBeenCalledWith({ data: { agentId: "a-new", connectCodeId: "c1" }, where: { id: "s1" } });
      expect(tx.serverAgent.deleteMany).toHaveBeenCalledWith({ where: { id: "dead", servers: { none: {} } } });
      expect(forgetAgent).toHaveBeenCalledWith("dead");
    });

    it("keeps the old agent when another account still has a server on it", async () => {
      const { forgetAgent, service } = build({ agentDeleted: 0, code: codeRow({ serverId: "s1" }), previousAgentId: "shared" });

      await service.enroll(dto());

      expect(forgetAgent).not.toHaveBeenCalled();
    });

    it("refuses a bound code on a machine where the account has another server", async () => {
      const { events, service } = build({ agentByMachine: { id: "a2" }, code: codeRow({ serverId: "s1" }), ownServer: { id: "s2", name: "Other" } });

      await expect(service.enroll(dto())).rejects.toThrow(ConflictException);
      expect(events).toEqual([]);
    });

    it("refuses an unknown code with the same message as an expired one", async () => {
      await expect(build({ code: null }).service.enroll(dto())).rejects.toThrow("Der Befehl ist abgelaufen");
    });

    it("refuses when the conditional use count finds the code expired or used up", async () => {
      const { events, service, tx } = build({ claimed: 0 });

      await expect(service.enroll(dto())).rejects.toThrow(GoneException);
      expect(tx.server.create).not.toHaveBeenCalled();
      expect(events).toEqual([]);
    });
  });
});
