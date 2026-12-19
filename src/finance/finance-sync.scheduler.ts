import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FinanceConnectionKind, FinanceConnectionStatus } from "@prisma/client";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { PushService } from "../push/push.service";
import { expiryReminderDue, scalableExpiresPush } from "./finance-push";
import { isDue } from "./finance-sync-due";
import { FinanceSyncService } from "./finance-sync.service";
import { REMINDER_LEAD_MS, SCHEDULER_TICK_MS } from "./finance.constants";

const FIRST_TICK_DELAY_MS = 90 * 1000;
const MAX_PER_ROUND = 50;

/** Reads the connections in the background and reminds about the Scalable login before it ends. */
@Injectable()
export class FinanceSyncScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FinanceSyncScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private firstTick: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: FinanceSyncService,
    private readonly push: PushService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  onModuleInit() {
    // The e2e tests must not call banks or the Scalable CLI on their own.
    if (this.config.get("NODE_ENV", { infer: true }) === "test") return;

    this.timer = setInterval(() => void this.tick(), SCHEDULER_TICK_MS);
    this.timer.unref();
    this.firstTick = setTimeout(() => void this.tick(), FIRST_TICK_DELAY_MS);
    this.firstTick.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.firstTick) clearTimeout(this.firstTick);
  }

  async tick(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      await this.remindAboutExpiry(now);
      await this.runDue(now);
    } catch (error) {
      this.logger.warn(`Finance round failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }

  /** Reads every connection that is due, one after the other. A bank that wants an approval is not waited for. */
  async runDue(now: Date): Promise<number> {
    const connections = await this.prisma.financeConnection.findMany({
      orderBy: { lastAttemptAt: { nulls: "first", sort: "asc" } },
      take: MAX_PER_ROUND,
      where: { status: { in: [FinanceConnectionStatus.OK, FinanceConnectionStatus.ERROR] } }
    });
    let started = 0;

    for (const connection of connections.filter((entry) => isDue(entry, now))) {
      // Scalable has nothing to read before the depot is chosen.
      if (connection.kind === FinanceConnectionKind.SCALABLE && connection.expiresAt === null) continue;

      await this.sync.sync(connection, false, now);
      started++;
    }

    return started;
  }

  /** "Scalable läuft morgen ab", once per login. */
  async remindAboutExpiry(now: Date): Promise<void> {
    const connections = await this.prisma.financeConnection.findMany({
      where: { expiresAt: { gt: now, lte: new Date(now.getTime() + REMINDER_LEAD_MS) }, kind: FinanceConnectionKind.SCALABLE, reminderSentAt: null, status: FinanceConnectionStatus.OK }
    });

    for (const connection of connections.filter((entry) => expiryReminderDue(entry, now))) {
      await this.prisma.financeConnection.update({ data: { reminderSentAt: now }, where: { id: connection.id } });
      await this.push.sendToUsers([connection.userId], scalableExpiresPush());
    }
  }
}
