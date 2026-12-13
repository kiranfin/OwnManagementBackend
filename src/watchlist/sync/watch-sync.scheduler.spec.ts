import { ConfigService } from "@nestjs/config";
import { WatchStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { WatchSyncScheduler } from "./watch-sync.scheduler";
import { WatchSyncService } from "./watch-sync.service";

const NOW = new Date("2030-01-10T12:00:00Z");

function setup(ids: string[], syncItem: jest.Mock) {
  const findMany = jest.fn().mockResolvedValue(ids.map((id) => ({ id })));
  const prisma = { watchItem: { findMany } } as unknown as PrismaService;
  const config = { get: () => "production" } as unknown as ConfigService<never, true>;
  const scheduler = new WatchSyncScheduler(prisma, { syncItem } as unknown as WatchSyncService, config);

  return { findMany, scheduler };
}

describe("WatchSyncScheduler.runDue", () => {
  it("selects linked, auto synced, unfinished entries that were not synced for 12 hours", async () => {
    const { findMany, scheduler } = setup([], jest.fn());

    await scheduler.runDue(NOW, 0);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          autoSync: true,
          externalId: { not: null },
          OR: [{ syncedAt: null }, { syncedAt: { lt: new Date("2030-01-10T00:00:00Z") } }],
          status: { in: [WatchStatus.PLANNED, WatchStatus.WATCHING, WatchStatus.PAUSED] }
        }
      })
    );
  });

  it("goes on after an entry fails", async () => {
    const syncItem = jest.fn().mockRejectedValueOnce(new Error("TVMaze down")).mockResolvedValue(undefined);
    const { scheduler } = setup(["a", "b", "c"], syncItem);

    const synced = await scheduler.runDue(NOW, 0);

    expect(syncItem.mock.calls.map((call: unknown[]) => call[0])).toEqual(["a", "b", "c"]);
    expect(synced).toBe(2);
  });

  it("does not start a second round while one is running", async () => {
    let release: () => void = () => undefined;
    const syncItem = jest.fn<Promise<void>, []>().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    const { scheduler } = setup(["a"], syncItem);

    const first = scheduler.runDue(NOW, 0);
    await new Promise((resolve) => setImmediate(resolve));
    expect(await scheduler.runDue(NOW, 0)).toBe(0);

    release();
    await first;
  });
});
