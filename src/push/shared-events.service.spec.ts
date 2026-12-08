import { PrismaService } from "../prisma/prisma.service";
import { PushPayload, PushService } from "./push.service";
import { ITEM_DEBOUNCE_MS, SharedEventsService } from "./shared-events.service";

const lea = { displayName: "Lea", email: "lea@x.de", id: "u2" };

function setup() {
  const prisma = {
    householdMember: { findMany: jest.fn().mockResolvedValue([{ userId: "u1" }]) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: "u1" }), findUnique: jest.fn().mockResolvedValue(lea) }
  };
  const push = { sendToUsers: jest.fn<Promise<void>, [string[], PushPayload]>().mockResolvedValue(undefined) };
  const service = new SharedEventsService(prisma as unknown as PrismaService, push as unknown as PushService);
  return { prisma, push, service };
}

const task = { assigneeId: null, householdId: "h1", id: "t1", rotate: false, title: "Bad putzen" };
const flush = () => jest.advanceTimersByTimeAsync(ITEM_DEBOUNCE_MS + 1);
const settle = () => jest.advanceTimersByTimeAsync(0);

describe("SharedEventsService", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  describe("items", () => {
    it("sends one message for items added one after another", async () => {
      const { push, service } = setup();
      const event = { actorId: "u2", householdId: "h1", listId: "l1", listName: "Rewe" };

      service.itemAdded({ ...event, itemName: "Milch" });
      await jest.advanceTimersByTimeAsync(ITEM_DEBOUNCE_MS - 1000);
      service.itemAdded({ ...event, itemName: "Brot" });
      service.itemAdded({ ...event, itemName: "Butter" });
      await flush();

      expect(push.sendToUsers).toHaveBeenCalledTimes(1);
      expect(push.sendToUsers).toHaveBeenCalledWith(["u1"], { body: "Lea hat 3 Einträge zu Rewe hinzugefügt", data: { id: "l1", module: "shopping" }, title: "Einkauf" });
    });

    it("names the item when there is only one", async () => {
      const { push, service } = setup();

      service.itemAdded({ actorId: "u2", householdId: "h1", itemName: "Milch", listId: "l1", listName: "Rewe" });
      await flush();

      expect(push.sendToUsers.mock.calls[0][1].body).toBe("Lea hat Milch zu Rewe hinzugefügt");
    });

    it("sends nothing for a private market", async () => {
      const { push, service } = setup();

      service.itemAdded({ actorId: "u2", householdId: null, itemName: "Milch", listId: "l1", listName: "Rewe" });
      await flush();

      expect(push.sendToUsers).not.toHaveBeenCalled();
    });

    it("only asks for the other members who switched shared push on", async () => {
      const { prisma, service } = setup();

      service.itemAdded({ actorId: "u2", householdId: "h1", itemName: "Milch", listId: "l1", listName: "Rewe" });
      await flush();

      expect(prisma.householdMember.findMany).toHaveBeenCalledWith({ select: { userId: true }, where: { householdId: "h1", user: { pushSharedEnabled: true }, userId: { not: "u2" } } });
    });

    it("sends nothing when nobody wants it", async () => {
      const { prisma, push, service } = setup();
      prisma.householdMember.findMany.mockResolvedValue([]);

      service.itemAdded({ actorId: "u2", householdId: "h1", itemName: "Milch", listId: "l1", listName: "Rewe" });
      await flush();

      expect(push.sendToUsers).not.toHaveBeenCalled();
    });
  });

  describe("routines", () => {
    it("tells the other person who completed a shared routine", async () => {
      const { push, service } = setup();

      service.routineCompleted({ actorId: "u2", task });
      await settle();

      expect(push.sendToUsers).toHaveBeenCalledWith(["u1"], { body: "Lea hat Bad putzen erledigt", data: { id: "t1", module: "household" }, title: "Haushalt" });
    });

    it("says Du bist dran when the rotation hands the routine over", async () => {
      const { push, service } = setup();

      service.routineCompleted({ actorId: "u2", task: { ...task, assigneeId: "u1", rotate: true } });
      await settle();

      expect(push.sendToUsers).toHaveBeenCalledTimes(1);
      expect(push.sendToUsers).toHaveBeenCalledWith(["u1"], expect.objectContaining({ body: "Du bist dran: Bad putzen" }));
    });

    it("sends nothing for a private routine", async () => {
      const { push, service } = setup();

      service.routineCompleted({ actorId: "u2", task: { ...task, householdId: null } });
      await settle();

      expect(push.sendToUsers).not.toHaveBeenCalled();
    });

    it("tells the new assignee, but not for their own change or an unchanged assignee", async () => {
      const { push, service } = setup();

      service.routineAssigned({ actorId: "u2", previousAssigneeId: null, task: { ...task, assigneeId: "u1" } });
      service.routineAssigned({ actorId: "u2", previousAssigneeId: "u1", task: { ...task, assigneeId: "u1" } });
      service.routineAssigned({ actorId: "u2", previousAssigneeId: null, task: { ...task, assigneeId: "u2" } });
      await settle();

      expect(push.sendToUsers).toHaveBeenCalledTimes(1);
      expect(push.sendToUsers).toHaveBeenCalledWith(["u1"], expect.objectContaining({ body: "Du bist dran: Bad putzen" }));
    });

    it("does not tell someone who switched shared push off", async () => {
      const { prisma, push, service } = setup();
      prisma.user.findFirst.mockResolvedValue(null);

      service.routineAssigned({ actorId: "u2", previousAssigneeId: null, task: { ...task, assigneeId: "u1" } });
      await settle();

      expect(push.sendToUsers).not.toHaveBeenCalled();
    });
  });

  describe("members", () => {
    it("tells the household who joined and who left", async () => {
      const { push, service } = setup();

      service.memberJoined("h1", "u2");
      service.memberLeft("h1", "u2");
      await settle();

      expect(push.sendToUsers.mock.calls.map((call) => call[1].body)).toEqual(["Lea ist deinem Haushalt beigetreten", "Lea hat deinen Haushalt verlassen"]);
    });
  });

  it("drops waiting messages when the module shuts down", async () => {
    const { push, service } = setup();

    service.itemAdded({ actorId: "u2", householdId: "h1", itemName: "Milch", listId: "l1", listName: "Rewe" });
    service.onModuleDestroy();
    await flush();

    expect(push.sendToUsers).not.toHaveBeenCalled();
  });
});
