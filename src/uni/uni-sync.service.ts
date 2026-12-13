import { Injectable, Logger } from "@nestjs/common";
import { Prisma, UniFeed, UniFeedSource } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { PushService } from "../push/push.service";
import { mapCampusEvent } from "./campus.mapper";
import { classifyIliasEvent } from "./ilias.mapper";
import { parseIcs } from "./ics.parser";
import { FAILURE_PUSH_AFTER_MS } from "./uni.constants";
import { syncCampusEvents } from "./uni-campus.sync";
import { UniFeedClient, UniFeedError } from "./uni-feed.client";
import { NewDeadline, syncIliasEntries } from "./uni-ilias.sync";
import { newDeadlinesPush, syncProblemPush } from "./uni-push";
import { UniSettingsService } from "./uni-settings.service";

const TRANSACTION_TIMEOUT_MS = 30_000;
const NOT_A_CALENDAR = /BEGIN:VCALENDAR/i;
const GENERIC_ERROR = "Die Synchronisation ist fehlgeschlagen";

export type UniSyncResult = { error: string | null; eventCount: number; newDeadlines: number; source: UniFeedSource };

type Imported = { eventCount: number; newDeadlines: NewDeadline[] };

/**
 * Reads a feed and writes it. A feed that cannot be read, is not a calendar or suddenly has no events changes nothing
 * and only records the error, so a broken ILIAS page never wipes the todos. Never throws for a feed problem.
 */
@Injectable()
export class UniSyncService {
  private readonly logger = new Logger(UniSyncService.name);
  private readonly running = new Map<string, Promise<UniSyncResult>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: UniFeedClient,
    private readonly push: PushService,
    private readonly settings: UniSettingsService
  ) {}

  /** Syncs the feeds of one user, C@MPUS first because ILIAS suggestions read its dates. */
  async syncUser(userId: string, source?: UniFeedSource, now = new Date()): Promise<UniSyncResult[]> {
    const feeds = await this.prisma.uniFeed.findMany({ orderBy: { source: "asc" }, where: { source, userId } });
    const results: UniSyncResult[] = [];

    for (const feed of feeds) results.push(await this.syncFeed(feed, now));

    return results;
  }

  /** A second call for a feed that is syncing right now waits for the first one instead of starting another. */
  syncFeed(feed: UniFeed, now = new Date()): Promise<UniSyncResult> {
    const active = this.running.get(feed.id);
    if (active) return active;

    const run = this.runFeed(feed, now).finally(() => this.running.delete(feed.id));
    this.running.set(feed.id, run);

    return run;
  }

  private async runFeed(feed: UniFeed, now: Date): Promise<UniSyncResult> {
    await this.prisma.uniFeed.update({ data: { lastAttemptAt: now }, where: { id: feed.id } });

    try {
      const imported = await this.importFeed(feed, await this.client.fetch(feed.url), now);

      await this.prisma.uniFeed.update({
        data: {
          failingSince: null,
          failurePushedAt: null,
          firstSyncedAt: feed.firstSyncedAt ?? now,
          lastError: null,
          lastEventCount: imported.eventCount,
          lastSuccessAt: now
        },
        where: { id: feed.id }
      });
      // The first sync finds the whole semester, that must not be a flood of "new" messages.
      if (feed.firstSyncedAt) await this.pushNewDeadlines(feed.userId, imported.newDeadlines, now);

      return { error: null, eventCount: imported.eventCount, newDeadlines: imported.newDeadlines.length, source: feed.source };
    } catch (error) {
      return this.recordFailure(feed, error, now);
    }
  }

  private async importFeed(feed: UniFeed, text: string, now: Date): Promise<Imported> {
    if (!NOT_A_CALENDAR.test(text)) throw new UniFeedError("Das ist kein Kalender");

    const { events } = parseIcs(text);
    if (events.length === 0 && (feed.lastEventCount ?? 0) > 0) throw new UniFeedError("Der Kalender ist leer, es wurde nichts geändert");

    const { autoAssign, reminder } = await this.settings.get(feed.userId);

    const newDeadlines = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        if (feed.source === "CAMPUS") {
          await syncCampusEvents(tx, feed.userId, events.map(mapCampusEvent), now);
          return [];
        }

        const entries = events.flatMap((event) => classifyIliasEvent(event) ?? []);
        return syncIliasEntries(tx, { autoAssign, entries, now, reminder, userId: feed.userId });
      },
      { timeout: TRANSACTION_TIMEOUT_MS }
    );

    return { eventCount: events.length, newDeadlines };
  }

  private async recordFailure(feed: UniFeed, error: unknown, now: Date): Promise<UniSyncResult> {
    const message = error instanceof UniFeedError ? error.message : GENERIC_ERROR;
    if (!(error instanceof UniFeedError)) this.logger.error(`Sync of ${feed.source} failed: ${error instanceof Error ? error.message : String(error)}`);

    const failingSince = feed.failingSince ?? now;
    await this.prisma.uniFeed.update({ data: { failingSince, lastError: message }, where: { id: feed.id } });

    if (!feed.failurePushedAt && now.getTime() - failingSince.getTime() >= FAILURE_PUSH_AFTER_MS) {
      const { pushSyncProblem } = await this.settings.get(feed.userId);

      if (pushSyncProblem) {
        await this.push.sendToUsers([feed.userId], syncProblemPush(feed.source));
        await this.prisma.uniFeed.update({ data: { failurePushedAt: now }, where: { id: feed.id } });
      }
    }

    return { error: message, eventCount: 0, newDeadlines: 0, source: feed.source };
  }

  /** Only deadlines that are still ahead are news. */
  private async pushNewDeadlines(userId: string, created: NewDeadline[], now: Date): Promise<void> {
    const upcoming = created.filter((deadline) => deadline.dueAt > now);
    if (upcoming.length === 0 || !(await this.settings.get(userId)).pushNewDeadline) return;

    const courseIds = [...new Set(upcoming.flatMap((deadline) => deadline.courseId ?? []))];
    const courses = await this.prisma.uniCourse.findMany({ select: { abbreviation: true, id: true }, where: { id: { in: courseIds }, userId } });
    const abbreviations = new Map(courses.map((course) => [course.id, course.abbreviation]));

    await this.push.sendToUsers(
      [userId],
      newDeadlinesPush(upcoming.map((deadline) => ({ abbreviation: abbreviations.get(deadline.courseId ?? "") ?? null, dueAt: deadline.dueAt, title: deadline.title })))
    );
  }
}
