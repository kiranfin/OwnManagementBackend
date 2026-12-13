import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { UniFeed, UniFeedSource } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { MANUAL_SYNC_COOLDOWN_MS, UNI_FEED_HOSTS } from "./uni.constants";
import { UniSyncService } from "./uni-sync.service";
import { urlHint, validateFeedUrl } from "./uni-feed.validation";

/** What the app may know about a feed. The URL holds the token, so it never leaves the server. */
export type FeedStatus = {
  failingSince: Date | null;
  host: string;
  lastError: string | null;
  lastEventCount: number | null;
  lastSuccessAt: Date | null;
  source: UniFeedSource;
  urlHint: string;
};

const toStatus = (feed: UniFeed): FeedStatus => ({
  failingSince: feed.failingSince,
  host: UNI_FEED_HOSTS[feed.source],
  lastError: feed.lastError,
  lastEventCount: feed.lastEventCount,
  lastSuccessAt: feed.lastSuccessAt,
  source: feed.source,
  urlHint: urlHint(feed.url)
});

/** Saving, removing and syncing the personal feed links. */
@Injectable()
export class UniFeedsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: UniSyncService
  ) {}

  async list(userId: string): Promise<FeedStatus[]> {
    const feeds = await this.prisma.uniFeed.findMany({ orderBy: { source: "asc" }, where: { userId } });
    return feeds.map(toStatus);
  }

  /** Saves a link and reads it at once. A new link starts clean, so its first sync does not push the whole semester. */
  async save(userId: string, source: UniFeedSource, input: string): Promise<FeedStatus> {
    const url = validateFeedUrl(source, input);
    const reset = { failingSince: null, failurePushedAt: null, firstSyncedAt: null, lastAttemptAt: null, lastError: null, lastEventCount: null, lastSuccessAt: null };

    await this.prisma.uniFeed.upsert({ create: { source, url, userId }, update: { url, ...reset }, where: { userId_source: { source, userId } } });
    await this.sync.syncUser(userId, source);

    const feed = await this.prisma.uniFeed.findUniqueOrThrow({ where: { userId_source: { source, userId } } });
    return toStatus(feed);
  }

  /** Removes the link. Dates and todos stay, they just stop updating. */
  async remove(userId: string, source: UniFeedSource): Promise<{ success: true }> {
    await this.prisma.uniFeed.deleteMany({ where: { source, userId } });
    return { success: true };
  }

  /** The "sync now" button. Blocked for a few minutes after any sync, so a nervous thumb does not hammer the university. */
  async syncNow(userId: string, now = new Date()): Promise<FeedStatus[]> {
    const feeds = await this.prisma.uniFeed.findMany({ select: { lastAttemptAt: true }, where: { userId } });
    const last = Math.max(0, ...feeds.map((feed) => feed.lastAttemptAt?.getTime() ?? 0));

    if (now.getTime() - last < MANUAL_SYNC_COOLDOWN_MS) {
      throw new HttpException("Bitte warte kurz, gerade wurde synchronisiert", HttpStatus.TOO_MANY_REQUESTS);
    }

    await this.sync.syncUser(userId, undefined, now);
    return this.list(userId);
  }
}
