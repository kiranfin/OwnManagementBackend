import { PrismaService } from "../prisma/prisma.service";
import { WaterService } from "./water.service";

const row = { createdAt: new Date("2026-12-09T08:00:00Z"), day: "2026-12-09", diaryEntryId: null, id: "w1", kind: "WATER", ml: 250 };

function setup() {
  const tx = { diaryEntry: { create: jest.fn().mockResolvedValue({ id: "d1" }) }, waterEntry: { create: jest.fn().mockResolvedValue({ ...row, diaryEntryId: "d1", kind: "JUICE" }) } };
  const prisma = {
    $transaction: jest.fn((run: unknown) => (typeof run === "function" ? (run as (client: typeof tx) => unknown)(tx) : Promise.all(run as unknown[]))),
    diaryEntry: { deleteMany: jest.fn() },
    waterEntry: { create: jest.fn().mockResolvedValue(row), delete: jest.fn(), findFirst: jest.fn(), findUnique: jest.fn().mockResolvedValue(null) }
  };
  return { prisma, service: new WaterService(prisma as unknown as PrismaService), tx };
}

const dto = { clientId: "c1", day: "2026-12-09", kind: "WATER" as const, ml: 250 };

describe("WaterService", () => {
  it("logs water without a diary entry", async () => {
    const { prisma, service, tx } = setup();

    await expect(service.add("u1", dto)).resolves.toMatchObject({ id: "w1", ml: 250 });
    expect(prisma.waterEntry.create).toHaveBeenCalled();
    expect(tx.diaryEntry.create).not.toHaveBeenCalled();
  });

  it("creates a snack entry for juice with the kcal of the amount", async () => {
    const { service, tx } = setup();

    await service.add("u1", { ...dto, kind: "JUICE", ml: 200 });

    expect(tx.diaryEntry.create.mock.calls[0][0].data).toMatchObject({ amount: 200, kcal: 90, meal: "SNACK", source: "DRINK", unit: "ML" });
    expect(tx.waterEntry.create.mock.calls[0][0].data).toMatchObject({ diaryEntryId: "d1", kind: "JUICE", ml: 200 });
  });

  it("ignores a replayed clientId", async () => {
    const { prisma, service } = setup();
    prisma.waterEntry.findUnique.mockResolvedValue(row);

    await service.add("u1", dto);

    expect(prisma.waterEntry.create).not.toHaveBeenCalled();
  });

  it("removes the linked diary entry with the drink", async () => {
    const { prisma, service } = setup();
    prisma.waterEntry.findFirst.mockResolvedValue({ ...row, diaryEntryId: "d1" });

    await service.remove("u1", "w1");

    expect(prisma.waterEntry.delete).toHaveBeenCalledWith({ where: { id: "w1" } });
    expect(prisma.diaryEntry.deleteMany).toHaveBeenCalledWith({ where: { id: "d1", userId: "u1" } });
  });
});
