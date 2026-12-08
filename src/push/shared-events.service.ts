import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { displayNameOf, personSelect } from "../common/person";
import { PrismaService } from "../prisma/prisma.service";
import { PushPayload, PushService } from "./push.service";

/** Items added one after another are one message, sent this long after the last one. */
export const ITEM_DEBOUNCE_MS = 2 * 60 * 1000;

type PendingItems = { actorId: string; count: number; firstName: string; householdId: string; listId: string; listName: string; timer: NodeJS.Timeout };

type RoutineRef = { assigneeId: string | null; householdId: string | null; id: string; rotate: boolean; title: string };

/**
 * Push messages for what one household member does on shared entries. The other member gets them if they did not
 * switch them off, nobody gets one for their own actions. Everything runs in the background and never fails a request.
 * The debounce state lives in memory, which is fine for the single backend instance.
 */
@Injectable()
export class SharedEventsService implements OnModuleDestroy {
  private readonly logger = new Logger(SharedEventsService.name);
  private readonly pending = new Map<string, PendingItems>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService
  ) {}

  onModuleDestroy() {
    this.pending.forEach((entry) => clearTimeout(entry.timer));
    this.pending.clear();
  }

  /** An item was added to a market. Only shared markets (`householdId` set) notify. */
  itemAdded(event: { actorId: string; householdId: string | null; itemName: string; listId: string; listName: string }) {
    if (!event.householdId) return;

    const key = `${event.actorId}:${event.listId}`;
    const previous = this.pending.get(key);
    if (previous) clearTimeout(previous.timer);

    const timer = setTimeout(() => this.flushItems(key), ITEM_DEBOUNCE_MS);
    timer.unref();

    this.pending.set(key, {
      actorId: event.actorId,
      count: (previous?.count ?? 0) + 1,
      firstName: previous?.firstName ?? event.itemName,
      householdId: event.householdId,
      listId: event.listId,
      listName: event.listName,
      timer
    });
  }

  /** A routine was completed. When it rotates to the other person they hear "Du bist dran" instead. */
  routineCompleted(event: { actorId: string; task: RoutineRef }) {
    const { actorId, task } = event;
    if (!task.householdId) return;

    if (task.rotate && task.assigneeId && task.assigneeId !== actorId) {
      this.background(this.notifyUser(task.assigneeId, this.yourTurn(task)));
      return;
    }

    this.background(this.notifyOthers(task.householdId, actorId, (name) => ({ body: `${name} hat ${task.title} erledigt`, data: { id: task.id, module: "household" }, title: "Haushalt" })));
  }

  /** A routine was created or changed. Whoever it was handed to hears "Du bist dran". */
  routineAssigned(event: { actorId: string; previousAssigneeId: string | null; task: RoutineRef }) {
    const { actorId, previousAssigneeId, task } = event;
    if (!task.householdId || !task.assigneeId || task.assigneeId === actorId || task.assigneeId === previousAssigneeId) return;

    this.background(this.notifyUser(task.assigneeId, this.yourTurn(task)));
  }

  memberJoined(householdId: string, userId: string) {
    this.background(this.notifyOthers(householdId, userId, (name) => ({ body: `${name} ist deinem Haushalt beigetreten`, data: { module: "household" }, title: "Haushalt" })));
  }

  memberLeft(householdId: string, userId: string) {
    this.background(this.notifyOthers(householdId, userId, (name) => ({ body: `${name} hat deinen Haushalt verlassen`, data: { module: "household" }, title: "Haushalt" })));
  }

  private yourTurn(task: RoutineRef): PushPayload {
    return { body: `Du bist dran: ${task.title}`, data: { id: task.id, module: "household" }, title: "Haushalt" };
  }

  private flushItems(key: string) {
    const entry = this.pending.get(key);
    if (!entry) return;
    this.pending.delete(key);

    const { count, firstName, listId, listName } = entry;
    this.background(
      this.notifyOthers(entry.householdId, entry.actorId, (name) => ({
        body: count === 1 ? `${name} hat ${firstName} zu ${listName} hinzugefügt` : `${name} hat ${count} Einträge zu ${listName} hinzugefügt`,
        data: { id: listId, module: "shopping" },
        title: "Einkauf"
      }))
    );
  }

  /** Sends to the other members of the household who have shared push switched on. */
  private async notifyOthers(householdId: string, actorId: string, build: (actorName: string) => PushPayload) {
    const [actor, recipients] = await Promise.all([
      this.prisma.user.findUnique({ select: personSelect, where: { id: actorId } }),
      this.prisma.householdMember.findMany({ select: { userId: true }, where: { householdId, user: { pushSharedEnabled: true }, userId: { not: actorId } } })
    ]);
    if (!actor || recipients.length === 0) return;

    await this.push.sendToUsers(
      recipients.map((member) => member.userId),
      build(displayNameOf(actor))
    );
  }

  private async notifyUser(userId: string, payload: PushPayload) {
    const user = await this.prisma.user.findFirst({ select: { id: true }, where: { id: userId, pushSharedEnabled: true } });
    if (user) await this.push.sendToUsers([user.id], payload);
  }

  private background(work: Promise<void>) {
    work.catch((error: unknown) => this.logger.warn(`Shared push failed: ${error instanceof Error ? error.message : "unknown error"}`));
  }
}
