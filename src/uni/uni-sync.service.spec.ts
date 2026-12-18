import { UniFeed } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { PushService } from "../push/push.service";
import { UniFeedClient, UniFeedError } from "./uni-feed.client";
import { UniSettingsService } from "./uni-settings.service";
import { UniSyncService } from "./uni-sync.service";

const NOW = new Date("2026-12-14T10:00:00Z");
const HOUR_MS = 60 * 60 * 1000;
const EMPTY_CALENDAR = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n";

const feed = (overrides: Partial<UniFeed> = {}): UniFeed => ({
  createdAt: NOW,
  failingSince: null,
  failurePushedAt: null,
  firstSyncedAt: new Date("2026-12-01T10:00:00Z"),
  id: "feed-1",
  lastAttemptAt: null,
  lastError: null,
  lastEventCount: 12,
  lastSuccessAt: null,
  source: "ILIAS",
  updatedAt: NOW,
  url: "https://ilias3.uni-stuttgart.de/calendar.php?token=secret",
  userId: "user-1",
  ...overrides
});

function setup(fetched: string | Error, settings = { autoAssign: true, pushNewDeadline: true, pushSyncProblem: true, reminder: "EVENING_BEFORE" }) {
  const prisma = { $transaction: jest.fn(), uniCourse: { findMany: jest.fn(() => Promise.resolve([])) }, uniFeed: { update: jest.fn() } };
  const client = { fetch: jest.fn(() => (fetched instanceof Error ? Promise.reject(fetched) : Promise.resolve(fetched))) };
  const push = { sendToUsers: jest.fn() };
  const service = new UniSyncService(
    prisma as unknown as PrismaService,
    client as unknown as UniFeedClient,
    push as unknown as PushService,
    { get: jest.fn(() => Promise.resolve(settings)) } as unknown as UniSettingsService
  );

  return { prisma, push, service };
}

/** Lets background work (pushes) finish, they no longer hold the sync back. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

const lastUpdate = (prisma: { uniFeed: { update: jest.Mock } }) => (prisma.uniFeed.update.mock.calls.at(-1) as [{ data: Record<string, unknown> }])[0].data;

describe("UniSyncService", () => {
  it("writes nothing when the feed is suddenly empty and keeps the old event count", async () => {
    const { prisma, service } = setup(EMPTY_CALENDAR);

    const result = await service.syncFeed(feed(), NOW);

    expect(result.error).toBe("Der Kalender ist leer, es wurde nichts geändert");
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(lastUpdate(prisma)).toMatchObject({ failingSince: NOW, lastError: "Der Kalender ist leer, es wurde nichts geändert" });
    expect(lastUpdate(prisma)).not.toHaveProperty("lastEventCount");
  });

  it("writes nothing when the answer is not a calendar", async () => {
    const { prisma, service } = setup("<html>Login</html>");

    expect((await service.syncFeed(feed(), NOW)).error).toBe("Das ist kein Kalender");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("accepts an empty feed that was always empty and sets firstSyncedAt once", async () => {
    const { prisma, service } = setup(EMPTY_CALENDAR);
    prisma.$transaction.mockResolvedValue([]);

    const result = await service.syncFeed(feed({ firstSyncedAt: null, lastEventCount: null }), NOW);

    expect(result.error).toBeNull();
    expect(lastUpdate(prisma)).toMatchObject({ failingSince: null, firstSyncedAt: NOW, lastError: null, lastEventCount: 0, lastSuccessAt: NOW });
  });

  it("sends no push for deadlines found by the first sync", async () => {
    const { prisma, push, service } = setup(EMPTY_CALENDAR);
    prisma.$transaction.mockResolvedValue([{ courseId: null, dueAt: new Date("2026-12-20T22:59:00Z"), objectKey: "exc:1", title: "Blatt 1", uid: "1" }]);

    await service.syncFeed(feed({ firstSyncedAt: null, lastEventCount: null }), NOW);

    expect(push.sendToUsers).not.toHaveBeenCalled();
  });

  it("pushes a new deadline after the first sync, but only when it is still ahead", async () => {
    const { prisma, push, service } = setup(EMPTY_CALENDAR);
    const deadline = { courseId: null, objectKey: "exc:1", uid: "1" };
    prisma.$transaction.mockResolvedValue([
      { ...deadline, dueAt: new Date("2026-12-20T22:59:00Z"), title: "Blatt 6" },
      { ...deadline, dueAt: new Date("2026-12-01T22:59:00Z"), title: "Blatt 1" }
    ]);

    await service.syncFeed(feed({ lastEventCount: null }), NOW);
    await settled();

    expect(push.sendToUsers).toHaveBeenCalledTimes(1);
    expect(push.sendToUsers).toHaveBeenCalledWith(["user-1"], expect.objectContaining({ body: "Blatt 6, So 23:59", title: "Neue Abgabe" }));
  });

  it("respects the switch for new deadline pushes", async () => {
    const { prisma, push, service } = setup(EMPTY_CALENDAR, { autoAssign: true, pushNewDeadline: false, pushSyncProblem: true, reminder: "OFF" });
    prisma.$transaction.mockResolvedValue([{ courseId: null, dueAt: new Date("2026-12-20T22:59:00Z"), objectKey: "exc:1", title: "Blatt 6", uid: "1" }]);

    await service.syncFeed(feed({ lastEventCount: null }), NOW);

    expect(push.sendToUsers).not.toHaveBeenCalled();
  });

  it("pushes the sync problem once after a day of failures", async () => {
    const { prisma, push, service } = setup(new UniFeedError("Der Kalender ist nicht erreichbar"));

    await service.syncFeed(feed({ failingSince: new Date(NOW.getTime() - 25 * HOUR_MS) }), NOW);
    await settled();

    expect(push.sendToUsers).toHaveBeenCalledWith(["user-1"], expect.objectContaining({ body: "ILIAS ist seit gestern nicht erreichbar" }));
    expect(lastUpdate(prisma)).toEqual({ failurePushedAt: NOW });

    push.sendToUsers.mockClear();
    await service.syncFeed(feed({ failingSince: new Date(NOW.getTime() - 25 * HOUR_MS), failurePushedAt: NOW }), NOW);
    await settled();
    expect(push.sendToUsers).not.toHaveBeenCalled();
  });

  it("stays quiet for a failure that just started", async () => {
    const { push, service } = setup(new UniFeedError("Der Kalender ist nicht erreichbar"));

    await service.syncFeed(feed(), NOW);

    expect(push.sendToUsers).not.toHaveBeenCalled();
  });

  it("does not wait for a push to the phone before it answers", async () => {
    const { prisma, push, service } = setup(EMPTY_CALENDAR);
    prisma.$transaction.mockResolvedValue([{ courseId: null, dueAt: new Date("2026-12-20T22:59:00Z"), objectKey: "exc:1", title: "Blatt 6", uid: "1" }]);
    push.sendToUsers.mockReturnValue(new Promise(() => undefined));

    await expect(service.syncFeed(feed({ lastEventCount: null }), NOW)).resolves.toMatchObject({ error: null, newDeadlines: 1 });
  });

  it("downloads the feeds of a user side by side and still writes C@MPUS first", async () => {
    const downloads: string[] = [];
    const finish: Record<string, () => void> = {};
    const prisma = { $transaction: jest.fn(() => Promise.resolve([])), uniCourse: { findMany: jest.fn() }, uniFeed: { findMany: jest.fn(), update: jest.fn() } };
    prisma.uniFeed.findMany.mockResolvedValue([feed({ id: "campus", source: "CAMPUS", url: "https://campus.uni-stuttgart.de/a" }), feed({ id: "ilias", source: "ILIAS" })]);
    const client = {
      fetch: jest.fn((url: string) => {
        downloads.push(url);
        return new Promise<string>((resolve) => (finish[url] = () => resolve(EMPTY_CALENDAR)));
      })
    };
    const service = new UniSyncService(
      prisma as unknown as PrismaService,
      client as unknown as UniFeedClient,
      { sendToUsers: jest.fn() } as unknown as PushService,
      { get: jest.fn(() => Promise.resolve({ autoAssign: true, pushNewDeadline: false, pushSyncProblem: false, reminder: "OFF" })) } as unknown as UniSettingsService
    );

    const run = service.syncUser("user-1", undefined, NOW);
    await settled();

    // Both downloads are under way before the first one has finished.
    expect(downloads).toHaveLength(2);

    Object.values(finish).forEach((done) => done());
    const results = await run;

    expect(results.map((result) => result.source)).toEqual(["CAMPUS", "ILIAS"]);
  });
});
