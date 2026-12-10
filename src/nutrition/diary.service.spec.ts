import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { BodyService } from "./body.service";
import { DiaryService } from "./diary.service";
import { FoodRow } from "./food.mapper";
import { FoodsService } from "./foods.service";

const apple = { barcode: null, brand: null, carbs: 13.8, fat: 0.2, fiber: 2.4, id: "f1", kcal: 52, name: "Apfel", offCode: null, portions: [], protein: 0.3, salt: null, source: "BASIC", sugar: 10.4, unit: "G" } as unknown as FoodRow;
const stored = (overrides: Record<string, unknown> = {}) => ({ amount: 180, brand: null, carbs: 24.8, clientId: "c1", comboId: null, createdAt: new Date(), day: "2026-12-09", fat: 0.4, foodId: "f1", id: "e1", kcal: 93.6, meal: "SNACK", name: "Apfel", portionLabel: null, protein: 0.5, source: "FOOD", unit: "G", userId: "u1", ...overrides });

function setup() {
  const prisma = {
    $transaction: jest.fn((operations: unknown[]) => Promise.all(operations)),
    diaryEntry: { create: jest.fn(), createManyAndReturn: jest.fn(), delete: jest.fn(), deleteMany: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), findUniqueOrThrow: jest.fn(), update: jest.fn() },
    waterEntry: { deleteMany: jest.fn(), updateMany: jest.fn() }
  };
  const foods = { resolve: jest.fn().mockResolvedValue(apple) };
  const service = new DiaryService(prisma as unknown as PrismaService, foods as unknown as FoodsService, {} as BodyService);
  return { foods, prisma, service };
}

const dto = { amount: 180, clientId: "c1", day: "2026-12-09", foodId: "f1", meal: "SNACK" as const };

describe("DiaryService", () => {
  it("stores a snapshot of the values for the amount", async () => {
    const { prisma, service } = setup();
    prisma.diaryEntry.findUnique.mockResolvedValue(null);
    prisma.diaryEntry.create.mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve(stored(data)));

    const entry = await service.createEntry("u1", dto);

    expect(prisma.diaryEntry.create.mock.calls[0][0].data).toMatchObject({ carbs: 24.8, fat: 0.4, kcal: 93.6, name: "Apfel", protein: 0.5, unit: "G", userId: "u1" });
    expect(entry.kcal).toBe(93.6);
  });

  it("ignores a replayed clientId", async () => {
    const { foods, prisma, service } = setup();
    prisma.diaryEntry.findUnique.mockResolvedValue(stored());

    const entry = await service.createEntry("u1", dto);

    expect(entry.id).toBe("e1");
    expect(foods.resolve).not.toHaveBeenCalled();
    expect(prisma.diaryEntry.create).not.toHaveBeenCalled();
  });

  it("returns the stored entry when a replay raced with the first request", async () => {
    const { prisma, service } = setup();
    prisma.diaryEntry.findUnique.mockResolvedValue(null);
    prisma.diaryEntry.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("unique", { clientVersion: "6", code: "P2002" }));
    prisma.diaryEntry.findUniqueOrThrow.mockResolvedValue(stored());

    await expect(service.createEntry("u1", dto)).resolves.toMatchObject({ id: "e1" });
  });

  it("scales the snapshot when the amount changes and keeps a drink's water entry in step", async () => {
    const { prisma, service } = setup();
    prisma.diaryEntry.findFirst.mockResolvedValue(stored());
    prisma.diaryEntry.update.mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve(stored(data)));

    await service.updateEntry("u1", "e1", { amount: 90 });

    expect(prisma.diaryEntry.update.mock.calls[0][0].data).toMatchObject({ amount: 90, carbs: 12.4, kcal: 46.8, protein: 0.3 });
    expect(prisma.waterEntry.updateMany).toHaveBeenCalledWith({ data: { day: "2026-12-09", ml: 90 }, where: { diaryEntryId: "e1" } });
  });

  it("copies entries as plain food entries with new client ids", async () => {
    const { prisma, service } = setup();
    prisma.diaryEntry.findMany.mockResolvedValue([stored({ source: "DRINK" }), stored({ clientId: "c2", id: "e2" })]);
    prisma.diaryEntry.createManyAndReturn.mockResolvedValue([]);

    await service.copyEntries("u1", { entryIds: ["e1", "e2"], toDay: "2026-12-10", toMeal: "DINNER" });

    const data = prisma.diaryEntry.createManyAndReturn.mock.calls[0][0].data as { clientId: string; day: string; meal: string; source: string }[];
    expect(data.map((row) => [row.day, row.meal, row.source])).toEqual([["2026-12-10", "DINNER", "FOOD"], ["2026-12-10", "DINNER", "FOOD"]]);
    expect(new Set(data.map((row) => row.clientId)).size).toBe(2);
  });
});
