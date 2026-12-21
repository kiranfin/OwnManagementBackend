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
import { syncExamTodos } from "./uni-exam-todos";
import { NewDeadline, syncIliasEntries } from "./uni-ilias.sync";
import { newDeadlinesPush, syncProblemPush } from "./uni-push";
import { UniSettingsService } from "./uni-settings.service";

const TRANSACTION_TIMEOUT_MS = 30_000;
const NOT_A_CALENDAR = /BEGIN:VCALENDAR/i;
const GENERIC_ERROR = "Die Synchronisation ist fehlgeschlagen";

export type UniSyncResult = { error: string | null; eventCount: number; newDeadlines: number; source: UniFeedSource };

type Imported = { eventCount: number; newDeadlines: NewDeadline[] };

/** What a download of a feed ended in, kept as a value so a failure waits for its turn instead of surfacing early. */
type Fetched = { text: string } | { error: unknown };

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

  /**
   * Syncs the feeds of one user. The downloads run side by side (each one can take the whole feed timeout), the writes
   * one after another with C@MPUS first because ILIAS suggestions read its dates.
   */
  async syncUser(userId: string, source?: UniFeedSource, now = new Date()): Promise<UniSyncResult[]> {
    const feeds = await this.prisma.uniFeed.findMany({ orderBy: { source: "asc" }, where: { source, userId } });
    const downloads = feeds.map((feed) => this.download(feed));
    const results: UniSyncResult[] = [];

    for (const [index, feed] of feeds.entries()) results.push(await this.syncFeed(feed, now, downloads[index]));

    return results;
  }

  /** A second call for a feed that is syncing right now waits for the first one instead of starting another. */
  syncFeed(feed: UniFeed, now = new Date(), download?: Promise<Fetched>): Promise<UniSyncResult> {
    const active = this.running.get(feed.id);
    if (active) return active;

    const run = this.runFeed(feed, now, download ?? this.download(feed)).finally(() => this.running.delete(feed.id));
    this.running.set(feed.id, run);

    return run;
  }

  private async download(feed: UniFeed): Promise<Fetched> {
    try {
      return { text: await this.client.fetch(feed.url) };
    } catch (error) {
      return { error };
    }
  }

  private async runFeed(feed: UniFeed, now: Date, download: Promise<Fetched>): Promise<UniSyncResult> {
    await this.prisma.uniFeed.update({ data: { lastAttemptAt: now }, where: { id: feed.id } });

    try {
      const fetched = await download;
      if ("error" in fetched) throw fetched.error;
      const imported = await this.importFeed(feed, fetched.text, now);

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
      if (feed.firstSyncedAt) this.inBackground("New deadline push", this.pushNewDeadlines(feed.userId, imported.newDeadlines, now));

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
        let created: NewDeadline[] = [];

        if (feed.source === "CAMPUS") {
          await syncCampusEvents(tx, feed.userId, events.map(mapCampusEvent), now);
        } else {
          const entries = events.flatMap((event) => classifyIliasEvent(event) ?? []);
          created = await syncIliasEntries(tx, { autoAssign, entries, now, reminder, userId: feed.userId });
        }

        // Exams come from C@MPUS, or from an ILIAS session the user promoted, so either feed can change them.
        await syncExamTodos(tx, feed.userId, now);
        return created;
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
      this.inBackground("Sync problem push", this.pushSyncProblem(feed, now));
    }

    return { error: message, eventCount: 0, newDeadlines: 0, source: feed.source };
  }

  private async pushSyncProblem(feed: UniFeed, now: Date): Promise<void> {
    const { pushSyncProblem } = await this.settings.get(feed.userId);
    if (!pushSyncProblem) return;

    await this.push.sendToUsers([feed.userId], syncProblemPush(feed.source));
    await this.prisma.uniFeed.update({ data: { failurePushedAt: now }, where: { id: feed.id } });
  }

  /** A message to the phone must not hold the sync request back, and a failed one is only worth a log line. */
  private inBackground(what: string, work: Promise<void>) {
    void work.catch((error: unknown) => this.logger.warn(`${what} failed: ${error instanceof Error ? error.message : String(error)}`));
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
