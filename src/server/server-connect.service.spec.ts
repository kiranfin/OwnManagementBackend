import { ConflictException, GoneException, NotFoundException } from "@nestjs/common";
import { ServerConnectCode } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { hashAgentToken } from "./agent-token";
import { hashConnectCode } from "./connect-code";
import { EnrollDto } from "./dto/connect.dto";
import { ServerConnectService } from "./server-connect.service";

const NOW = new Date("2026-12-17T12:00:00Z");
const BASE_URL = "https://om.example.com";

function codeRow(overrides: Partial<ServerConnectCode> = {}): ServerConnectCode {
  return {
    codeHash: hashConnectCode("7KQ4MZ2P"),
    createdAt: NOW,
    expiresAt: new Date(NOW.getTime() + 30 * 60 * 1000),
    id: "c1",
    maxUses: 10,
    serverId: null,
    userId: "u1",
    uses: 0,
    ...overrides
  };
}

const dto = (overrides: Partial<EnrollDto> = {}): EnrollDto => ({
  code: "7kq4-mz2p",
  hints: { address: "10.0.0.5", model: "vServer", vendor: "Hetzner" },
  info: { hostname: "kiranfin.example.com" },
  machineId: "machine-1",
  ...overrides
});

function build(options: { code?: ServerConnectCode | null; claimed?: number; sameMachine?: { id: string; name: string } | null; servers?: { color: string; short: string; sortOrder: number }[] } = {}) {
  const tx = {
    server: {
      create: jest.fn((args: { data: Record<string, unknown> }) => Promise.resolve({ id: "new", name: args.data.name as string })),
      findFirst: jest.fn(() => Promise.resolve(options.sameMachine ?? null)),
      findMany: jest.fn(() => Promise.resolve(options.servers ?? [])),
      update: jest.fn((args: { where: { id: string } }) => Promise.resolve({ id: args.where.id, name: "Existing" }))
    },
    serverConnectCode: { updateMany: jest.fn(() => Promise.resolve({ count: options.claimed ?? 1 })) }
  };
  const prisma = {
    $transaction: jest.fn((work: unknown) => (typeof work === "function" ? (work as (client: typeof tx) => Promise<unknown>)(tx) : Promise.all(work as Promise<unknown>[]))),
    server: { findFirst: jest.fn((): Promise<{ id: string } | null> => Promise.resolve({ id: "s1" })) },
    serverConnectCode: {
      create: jest.fn((args: { data: Record<string, unknown> }) => Promise.resolve({ id: "c9", ...args.data })),
      deleteMany: jest.fn(() => Promise.resolve({ count: 1 })),
      findFirst: jest.fn((): Promise<unknown> => Promise.resolve(null)),
      findUnique: jest.fn(() => Promise.resolve(options.code === undefined ? codeRow() : options.code))
    }
  };

  return { prisma, service: new ServerConnectService(prisma as unknown as PrismaService), tx };
}

describe("ServerConnectService", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("createCode", () => {
    it("replaces the open code of the user and gives a one hour command for ten servers", async () => {
      const { prisma, service } = build();

      const answer = await service.createCode("u1", BASE_URL);

      expect(prisma.serverConnectCode.deleteMany).toHaveBeenCalledWith({ where: { serverId: null, userId: "u1" } });
      expect(prisma.serverConnectCode.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ expiresAt: new Date("2026-12-17T13:00:00Z"), maxUses: 10, serverId: undefined, userId: "u1" }) as unknown
      });
      expect(answer.connectId).toBe("c9");
      expect(answer.code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
      expect(answer.command).toBe(`curl -fsSL ${BASE_URL}/api/agent/i/${answer.code.replace("-", "")} | sudo bash`);
      expect(answer.expiresAt).toBe("2026-12-17T13:00:00.000Z");
    });

    it("binds the code to one of the user's servers and allows a single use", async () => {
      const { prisma, service } = build();

      await service.createCode("u1", BASE_URL, "s1");

      expect(prisma.server.findFirst).toHaveBeenCalledWith({ select: { id: true }, where: { id: "s1", userId: "u1" } });
      expect(prisma.serverConnectCode.deleteMany).toHaveBeenCalledWith({ where: { serverId: "s1", userId: "u1" } });
      expect(prisma.serverConnectCode.create).toHaveBeenCalledWith({ data: expect.objectContaining({ maxUses: 1, serverId: "s1" }) as unknown });
    });

    it("answers 404 for a server of someone else", async () => {
      const { prisma, service } = build();
      prisma.server.findFirst.mockResolvedValueOnce(null);

      await expect(service.createCode("u1", BASE_URL, "foreign")).rejects.toThrow(NotFoundException);
      expect(prisma.serverConnectCode.create).not.toHaveBeenCalled();
    });
  });

  describe("status", () => {
    it("lists what connected with the code", async () => {
      const { prisma, service } = build();
      prisma.serverConnectCode.findFirst.mockResolvedValue({ enrolled: [{ id: "s1", name: "kiranfin" }], expiresAt: NOW });

      await expect(service.status("u1", "c1")).resolves.toEqual({ expiresAt: NOW.toISOString(), servers: [{ id: "s1", name: "kiranfin" }] });
      expect(prisma.serverConnectCode.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c1", userId: "u1" } }));
    });

    it("answers 404 for the code of someone else", async () => {
      const { prisma, service } = build();
      prisma.serverConnectCode.findFirst.mockResolvedValue(null);

      await expect(service.status("u2", "c1")).rejects.toThrow(NotFoundException);
    });
  });

  describe("isUsable", () => {
    it("is true for a live code and false for unknown, malformed, expired and used up ones", async () => {
      await expect(build().service.isUsable("7KQ4-MZ2P")).resolves.toBe(true);
      await expect(build({ code: null }).service.isUsable("7KQ4MZ2P")).resolves.toBe(false);
      await expect(build().service.isUsable("not a code; rm -rf /")).resolves.toBe(false);
      await expect(build({ code: codeRow({ expiresAt: new Date(NOW.getTime() - 1) }) }).service.isUsable("7KQ4MZ2P")).resolves.toBe(false);
      await expect(build({ code: codeRow({ uses: 10 }) }).service.isUsable("7KQ4MZ2P")).resolves.toBe(false);
    });
  });

  describe("enroll", () => {
    it("creates a server from the machine's hints with the next free name tag and color", async () => {
      const { service, tx } = build({ servers: [{ color: "blue", short: "KI", sortOrder: 3 }] });

      const answer = await service.enroll(dto());

      expect(answer).toMatchObject({ name: "kiranfin", serverId: "new" });
      expect(answer.token).toHaveLength(43);
      expect(tx.server.create).toHaveBeenCalledWith({
        data: {
          address: "10.0.0.5",
          agentTokenHash: hashAgentToken(answer.token),
          color: "teal",
          connectCodeId: "c1",
          machineIdHash: hashAgentToken("machine-1"),
          name: "kiranfin",
          provider: "Hetzner",
          short: "KIR",
          sortOrder: 4,
          userId: "u1"
        }
      });
    });

    it("reconnects the server of the same machine instead of adding a second one", async () => {
      const { service, tx } = build({ sameMachine: { id: "s7", name: "Home" } });

      const answer = await service.enroll(dto());

      expect(answer).toMatchObject({ serverId: "s7" });
      expect(tx.server.create).not.toHaveBeenCalled();
      expect(tx.server.update).toHaveBeenCalledWith({
        data: { agentTokenHash: hashAgentToken(answer.token), connectCodeId: "c1", machineIdHash: hashAgentToken("machine-1") },
        where: { id: "s7" }
      });
    });

    it("gives a bound code's server the new token and leaves its name alone", async () => {
      const { service, tx } = build({ code: codeRow({ maxUses: 1, serverId: "s1" }) });

      await service.enroll(dto());

      expect(tx.server.create).not.toHaveBeenCalled();
      expect(tx.server.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "s1" } }));
    });

    it("refuses a bound code on a machine that is already another server", async () => {
      const { service } = build({ code: codeRow({ maxUses: 1, serverId: "s1" }), sameMachine: { id: "s2", name: "Other" } });

      await expect(service.enroll(dto())).rejects.toThrow(ConflictException);
    });

    it("refuses an unknown code with the same message as an expired one", async () => {
      await expect(build({ code: null }).service.enroll(dto())).rejects.toThrow("Der Befehl ist abgelaufen");
    });

    it("refuses when the conditional use count finds the code expired or used up", async () => {
      const { service, tx } = build({ claimed: 0 });

      await expect(service.enroll(dto())).rejects.toThrow(GoneException);
      expect(tx.server.create).not.toHaveBeenCalled();
    });
  });
});
