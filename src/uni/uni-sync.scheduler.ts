import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { SYNC_INTERVAL_MS, TICK_MS } from "./uni.constants";
import { UniSyncService } from "./uni-sync.service";

const FIRST_TICK_DELAY_MS = 60 * 1000;
const MAX_FEEDS_PER_ROUND = 100;

/** Refreshes the personal feeds in the background, one after the other. */
@Injectable()
export class UniSyncScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UniSyncScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private firstTick: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: UniSyncService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  onModuleInit() {
    // The e2e tests must not call the university servers on their own.
    if (this.config.get("NODE_ENV", { infer: true }) === "test") return;

    this.timer = setInterval(() => void this.runDue(), TICK_MS);
    this.timer.unref();
    this.firstTick = setTimeout(() => void this.runDue(), FIRST_TICK_DELAY_MS);
    this.firstTick.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.firstTick) clearTimeout(this.firstTick);
  }

  /** Syncs every feed that was not tried for 4 hours. A failing feed is retried at the same pace, not every tick. */
  async runDue(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;

    try {
      const due = await this.prisma.uniFeed.findMany({
        // C@MPUS sorts before ILIAS, so a user's suggestions read fresh dates.
        orderBy: [{ userId: "asc" }, { source: "asc" }],
        take: MAX_FEEDS_PER_ROUND,
        where: { OR: [{ lastAttemptAt: null }, { lastAttemptAt: { lt: new Date(now.getTime() - SYNC_INTERVAL_MS) } }] }
      });
      let synced = 0;

      for (const feed of due) {
        try {
          await this.sync.syncFeed(feed, now);
          synced++;
        } catch (error) {
          this.logger.warn(`Sync of ${feed.source} feed ${feed.id} failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      return synced;
    } finally {
      this.running = false;
    }
  }
}
