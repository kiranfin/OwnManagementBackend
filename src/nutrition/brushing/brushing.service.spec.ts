import { NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { BrushingService } from "./brushing.service";

const row = {
  avgPressureMn: 1900, batteryEnd: 64, clientId: "b1", day: "2026-12-28", deletedAt: null, durationSec: 90, highPressureSec: 0,
  id: "s1", lowPressureSec: 4, maxPressureMn: 3400, mode: 0, source: "BRUSH", startedAt: new Date("2026-12-28T06:00:00.000Z"), userId: "u1"
};
const dto = { clientId: "b1", day: "2026-12-28", durationSec: 90, source: "BRUSH" as const, startedAt: "2026-12-28T06:00:00.000Z" };

function setup() {
  const brushingSession = {
    create: jest.fn().mockResolvedValue(row),
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue(null),
    findUniqueOrThrow: jest.fn(),
    update: jest.fn().mockResolvedValue({ ...row, durationSec: 120 })
  };
  const prisma = { $transaction: jest.fn((run: (client: unknown) => unknown) => run({ brushingSession })), brushingSession };
  return { prisma, service: new BrushingService(prisma as unknown as PrismaService) };
}

describe("BrushingService", () => {
  it("lists only sessions that are not deleted", async () => {
    const { prisma, service } = setup();

    await service.list("u1", { from: "2026-12-01", to: "2026-12-28" });

    expect(prisma.brushingSession.findMany.mock.calls[0][0].where).toMatchObject({ deletedAt: null, userId: "u1" });
    await expect(service.list("u1", { from: "2025-01-01", to: "2026-12-28" })).rejects.toThrow("400 Tage");
  });

  it("removes the typed entry a session of the brush replaces", async () => {
    const { prisma, service } = setup();
    prisma.brushingSession.findMany.mockResolvedValue([{ ...row, id: "m1", source: "MANUAL", startedAt: new Date("2026-12-28T06:05:00.000Z") }]);

    await expect(service.add("u1", dto)).resolves.toMatchObject({ replacedId: "m1", session: { id: "s1" } });
    expect(prisma.brushingSession.update).toHaveBeenCalledWith({ data: { deletedAt: expect.any(Date) }, where: { id: "m1" } });
  });

  it("does not look for typed entries when the new entry is typed itself", async () => {
    const { prisma, service } = setup();

    await service.add("u1", { ...dto, source: "MANUAL" });

    expect(prisma.brushingSession.findMany).not.toHaveBeenCalled();
  });

  it("takes over the longer duration of a known session", async () => {
    const { prisma, service } = setup();
    prisma.brushingSession.findUnique.mockResolvedValue(row);

    await expect(service.add("u1", { ...dto, durationSec: 120 })).resolves.toMatchObject({ session: { durationSec: 120 } });
    expect(prisma.brushingSession.create).not.toHaveBeenCalled();
  });

  it("keeps a deleted session deleted", async () => {
    const { prisma, service } = setup();
    prisma.brushingSession.findUnique.mockResolvedValue({ ...row, deletedAt: new Date() });

    await expect(service.add("u1", { ...dto, durationSec: 120 })).resolves.toEqual({ replacedId: null, session: null });
    expect(prisma.brushingSession.update).not.toHaveBeenCalled();
  });

  it("answers the stored session when a replay raced with the first request", async () => {
    const { prisma, service } = setup();
    prisma.brushingSession.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("duplicate", { clientVersion: "test", code: "P2002" }));
    prisma.brushingSession.findUniqueOrThrow.mockResolvedValue(row);

    await expect(service.add("u1", dto)).resolves.toMatchObject({ session: { id: "s1" } });
  });

  it("answers 404 for a session of somebody else", async () => {
    const { prisma, service } = setup();

    await expect(service.remove("u2", "s1")).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.brushingSession.findFirst).toHaveBeenCalledWith({ where: { id: "s1", userId: "u2" } });
    expect(prisma.brushingSession.update).not.toHaveBeenCalled();
  });
});
