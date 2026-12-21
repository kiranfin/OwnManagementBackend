import { BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { SleepNightDto } from "../dto/sleep.dto";
import { SleepService } from "./sleep.service";

const stored = (overrides: Record<string, unknown> = {}) => ({
  asleepMin: 420, awakenings: [], awakeMin: 10, bedAt: new Date("2026-12-20T22:30:00Z"), clientId: "c1", confidence: "OK", corrected: false, day: "2026-12-21", firstApp: null, id: "n1", ignored: false,
  preSleepApps: null, preSleepMin: null, source: "PHONE", stages: null, userId: "u1", wakeAt: new Date("2026-12-21T06:00:00Z"), ...overrides
});

const dto = (overrides: Partial<SleepNightDto> = {}): SleepNightDto => ({
  asleepMin: 420, awakenings: [], awakeMin: 10, bedAt: "2026-12-20T22:30:00.000Z", clientId: "c2", confidence: "OK", source: "PHONE", wakeAt: "2026-12-21T06:00:00.000Z", ...overrides
});

function setup(existing: ReturnType<typeof stored> | null = null) {
  const prisma = {
    sleepNight: {
      deleteMany: jest.fn(),
      findMany: jest.fn().mockResolvedValue([stored()]),
      findUnique: jest.fn().mockResolvedValue(existing),
      upsert: jest.fn().mockImplementation((args: { update: Record<string, unknown> }) => Promise.resolve(stored(args.update)))
    }
  };
  return { prisma, service: new SleepService(prisma as unknown as PrismaService) };
}

describe("SleepService", () => {
  it("lists the nights of a range as views with ISO times", async () => {
    const { prisma, service } = setup();

    const nights = await service.list("u1", { from: "2026-12-01", to: "2026-12-31" });

    expect(nights[0]).toMatchObject({ bedAt: "2026-12-20T22:30:00.000Z", day: "2026-12-21", source: "PHONE" });
    expect(prisma.sleepNight.findMany.mock.calls[0][0].where).toMatchObject({ userId: "u1" });
  });

  it("refuses more than 400 days at once", async () => {
    const { service } = setup();

    await expect(service.list("u1", { from: "2025-01-01", to: "2026-12-31" })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("stores a new night scoped to the user", async () => {
    const { prisma, service } = setup();

    await service.put("u1", "2026-12-21", dto());

    expect(prisma.sleepNight.upsert.mock.calls[0][0].create).toMatchObject({ day: "2026-12-21", userId: "u1" });
  });

  it("stores the phone estimate next to a watch night and answers it as ISO times", async () => {
    const { prisma, service } = setup();

    const night = await service.put("u1", "2026-12-21", dto({ phoneBedAt: "2026-12-20T23:10:00.000Z", phoneWakeAt: "2026-12-21T06:05:00.000Z", source: "HEALTH_CONNECT" }));

    expect(prisma.sleepNight.upsert.mock.calls[0][0].update).toMatchObject({ phoneBedAt: new Date("2026-12-20T23:10:00.000Z"), phoneWakeAt: new Date("2026-12-21T06:05:00.000Z") });
    expect(night).toMatchObject({ phoneBedAt: "2026-12-20T23:10:00.000Z", phoneWakeAt: "2026-12-21T06:05:00.000Z" });
  });

  it("answers null phone times for a night without an estimate", async () => {
    const { service } = setup();

    expect((await service.list("u1", { from: "2026-12-01", to: "2026-12-31" }))[0]).toMatchObject({ phoneBedAt: null, phoneWakeAt: null });
  });

  it("keeps a corrected night when a phone estimate arrives", async () => {
    const { prisma, service } = setup(stored({ corrected: true, source: "MANUAL" }));

    const night = await service.put("u1", "2026-12-21", dto());

    expect(prisma.sleepNight.upsert).not.toHaveBeenCalled();
    expect(night.source).toBe("MANUAL");
  });

  it("marks an ignored night as corrected so it stays", async () => {
    const { prisma, service } = setup(stored());

    await service.put("u1", "2026-12-21", dto({ ignored: true }));

    expect(prisma.sleepNight.upsert.mock.calls[0][0].update).toMatchObject({ corrected: true, ignored: true });
  });

  it("rejects a night that ends before it starts", async () => {
    const { service } = setup();

    await expect(service.put("u1", "2026-12-21", dto({ wakeAt: "2026-12-20T20:00:00.000Z" }))).rejects.toBeInstanceOf(BadRequestException);
  });

  it("removes only the night of the user", async () => {
    const { prisma, service } = setup();

    await service.remove("u1", "2026-12-21");

    expect(prisma.sleepNight.deleteMany).toHaveBeenCalledWith({ where: { day: "2026-12-21", userId: "u1" } });
  });
});
