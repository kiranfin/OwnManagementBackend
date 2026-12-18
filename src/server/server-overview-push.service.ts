import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { LiveHubService } from "../live/live-hub.service";
import { ServerChanges } from "./server-changes";
import { ServerOverviewService } from "./server-overview.service";

/** At most one overview per user in this time, so a busy minute of reports from many servers is one message. */
export const PUSH_WINDOW_MS = 5000;

/** Milliseconds to wait before the next push is allowed, 0 when it may go now. */
export function pushDelay(lastPushAt: number | undefined, now: number, windowMs = PUSH_WINDOW_MS): number {
  return lastPushAt === undefined ? 0 : Math.max(0, lastPushAt + windowMs - now);
}

/**
 * Sends the overview to the apps that are open, after something changed. A change inside the window is not lost: one
 * push is scheduled for the end of the window and carries the newest state. Without an open socket nothing is read.
 */
@Injectable()
export class ServerOverviewPush implements OnModuleDestroy {
  private readonly logger = new Logger(ServerOverviewPush.name);
  private readonly lastPushAt = new Map<string, number>();
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    changes: ServerChanges,
    private readonly hub: LiveHubService,
    private readonly overview: ServerOverviewService
  ) {
    changes.subscribe((userId) => this.schedule(userId));
  }

  onModuleDestroy() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private schedule(userId: string) {
    if (!this.hub.hasSockets(userId) || this.timers.has(userId)) return;

    const delay = pushDelay(this.lastPushAt.get(userId), Date.now());
    if (delay === 0) {
      void this.push(userId);
      return;
    }

    const timer = setTimeout(() => {
      this.timers.delete(userId);
      void this.push(userId);
    }, delay);
    timer.unref();
    this.timers.set(userId, timer);
  }

  private async push(userId: string) {
    this.lastPushAt.set(userId, Date.now());

    try {
      this.hub.send(userId, { overview: await this.overview.overview(userId), type: "server.overview" });
    } catch (error) {
      this.logger.warn(`Live overview failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
