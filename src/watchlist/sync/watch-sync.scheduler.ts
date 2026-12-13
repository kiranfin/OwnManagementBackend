import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { WatchStatus } from "@prisma/client";
import { AppEnv } from "../../config/env.validation";
import { PrismaService } from "../../prisma/prisma.service";
import { WatchSyncService } from "./watch-sync.service";

const HOUR_MS = 60 * 60 * 1000;
/** Entries are synced every 12 hours. The timer ticks hourly so a restart never skips or repeats a round. */
const SYNC_INTERVAL_MS = 12 * HOUR_MS;
const TICK_MS = HOUR_MS;
const FIRST_TICK_DELAY_MS = 60 * 1000;
/** TVMaze allows 20 calls per 10 seconds and AniList 30 per minute, so one entry every 2.5 seconds stays far below both. */
const PAUSE_BETWEEN_ENTRIES_MS = 2500;
const MAX_ENTRIES_PER_ROUND = 200;
const SYNCED_STATUSES = [WatchStatus.PLANNED, WatchStatus.WATCHING, WatchStatus.PAUSED];

/** Refreshes linked entries in the background, one after the other. */
@Injectable()
export class WatchSyncScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WatchSyncScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private firstTick: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: WatchSyncService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  onModuleInit() {
    // The e2e tests must not call public APIs on their own.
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

  /** Syncs every entry that has not been synced for 12 hours. An error of one entry is logged and does not stop the round. */
  async runDue(now = new Date(), pauseMs = PAUSE_BETWEEN_ENTRIES_MS): Promise<number> {
    if (this.running) return 0;
    this.running = true;

    try {
      const due = await this.prisma.watchItem.findMany({
        orderBy: { syncedAt: { nulls: "first", sort: "asc" } },
        select: { id: true },
        take: MAX_ENTRIES_PER_ROUND,
        where: {
          autoSync: true,
          externalId: { not: null },
          OR: [{ syncedAt: null }, { syncedAt: { lt: new Date(now.getTime() - SYNC_INTERVAL_MS) } }],
          status: { in: SYNCED_STATUSES }
        }
      });
      let synced = 0;

      for (const [index, { id }] of due.entries()) {
        if (index > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));

        try {
          await this.sync.syncItem(id, now);
          synced++;
        } catch (error) {
          this.logger.warn(`Sync of watch item ${id} failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      return synced;
    } finally {
      this.running = false;
    }
  }
}
