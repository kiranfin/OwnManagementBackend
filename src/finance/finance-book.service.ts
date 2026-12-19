import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FinanceConnection, FinanceConnectionStatus, Prisma } from "@prisma/client";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { PushService } from "../push/push.service";
import { approvalPush, failurePush, failureReminderDue } from "./finance-push";
import { dayKey, snapshotTotals } from "./finance-snapshot";

/** Writes what happened to a connection: the status, the error, the daily snapshot, and sends the reminder pushes. */
@Injectable()
export class FinanceBook {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  async markSuccess(id: string, now: Date, extra: Prisma.FinanceConnectionUpdateInput = {}): Promise<void> {
    await this.prisma.financeConnection.update({
      data: { failingSince: null, failurePushedAt: null, lastAttemptAt: now, lastError: null, lastSuccessAt: now, status: FinanceConnectionStatus.OK, ...extra },
      where: { id }
    });
  }

  /** Remembers the failure and tells the person once when it has lasted a day. */
  async markFailure(connection: FinanceConnection, message: string, now: Date): Promise<void> {
    const failingSince = connection.failingSince ?? now;
    const updated = await this.prisma.financeConnection.update({
      data: { failingSince, lastAttemptAt: now, lastError: message, status: FinanceConnectionStatus.ERROR },
      where: { id: connection.id }
    });

    if (!failureReminderDue(updated, now)) return;

    await this.prisma.financeConnection.update({ data: { failurePushedAt: now }, where: { id: connection.id } });
    await this.push.sendToUsers([connection.userId], failurePush(connection.kind));
  }

  /** The bank wants an approval. Only the first time per run is the person notified, not every 6 hours again. */
  async markNeedsApproval(connection: FinanceConnection, now: Date, notify: boolean): Promise<void> {
    await this.prisma.financeConnection.update({ data: { lastAttemptAt: now, status: FinanceConnectionStatus.NEEDS_APPROVAL }, where: { id: connection.id } });

    if (notify && connection.status !== FinanceConnectionStatus.NEEDS_APPROVAL) await this.push.sendToUsers([connection.userId], approvalPush());
  }

  async markExpired(connectionId: string, now: Date): Promise<void> {
    await this.prisma.financeConnection.update({ data: { lastAttemptAt: now, lastError: "Die Anmeldung ist abgelaufen", status: FinanceConnectionStatus.EXPIRED }, where: { id: connectionId } });
  }

  /** One row per user and day: today's totals of everything that is shown. A later sync of the same day overwrites it. */
  async recordSnapshot(userId: string, now: Date): Promise<void> {
    const accounts = await this.prisma.financeAccount.findMany({ select: { balanceCents: true, kind: true }, where: { userId, visible: true } });

    if (accounts.length === 0) return;

    const totals = snapshotTotals(accounts.map((account) => ({ balanceCents: account.balanceCents === null ? null : Number(account.balanceCents), kind: account.kind })));
    const day = dayKey(now, this.config.get("APP_TIME_ZONE", { infer: true }));
    const data = { cashCents: totals.cashCents, depotCents: totals.depotCents, giroCents: totals.giroCents, totalCents: totals.totalCents };

    await this.prisma.financeSnapshot.upsert({ create: { day, userId, ...data }, update: data, where: { userId_day: { day, userId } } });
  }
}
