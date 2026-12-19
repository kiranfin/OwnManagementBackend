import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { TtlCache } from "../common/ttl-cache";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { ChartRange, SnapshotPoint, dayKey, pointsForRange } from "./finance-snapshot";
import { ChartTimeframe } from "./scalable/read-commands";
import { ScChange, mapChart, mapChartReturn } from "./scalable/scalable-mapper";
import { ScRunner } from "./scalable/sc-runner";

const CACHE_MS = 15 * 60 * 1000;
const CACHE_ENTRIES = 50;
const TIMEFRAMES: Record<ChartRange, ChartTimeframe> = { "1J": "1y", "1M": "1m", "1W": "7d", "6M": "6m" };

/** `performance` is what the portfolio earned over the range, without deposits. It is `null` for our own snapshots, which cannot tell a deposit from a gain. */
export type DepotChart = { performance: ScChange | null; points: SnapshotPoint[]; source: "scalable" | "snapshots" };
type Loaded = { performance: ScChange | null; points: SnapshotPoint[] };

/**
 * The depot chart. The CLI draws it from Scalable's own history, which is better than our daily snapshots, but it is
 * slow and limited, so the answer is cached and our own snapshots take over when the CLI fails.
 */
@Injectable()
export class FinanceChartService {
  private readonly logger = new Logger(FinanceChartService.name);
  private readonly cache = new TtlCache<Loaded>(CACHE_MS, CACHE_ENTRIES);

  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: ScRunner,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  async get(userId: string, connectionId: string, portfolioId: string | null, range: ChartRange, now = new Date()): Promise<DepotChart> {
    if (portfolioId) {
      try {
        const loaded = await this.load(connectionId, portfolioId, TIMEFRAMES[range], now);

        if (loaded.points.length > 1) return { ...loaded, source: "scalable" };
      } catch (error) {
        this.logger.warn(`Depot chart from Scalable failed: ${error instanceof Error ? error.message : "unknown error"}`);
      }
    }

    return { performance: null, points: await this.fromSnapshots(userId, range, now), source: "snapshots" };
  }

  /** What the portfolio earned since the last close. `null` when the CLI cannot say, which is not the same as no change. */
  async today(connectionId: string, portfolioId: string, now = new Date()): Promise<ScChange | null> {
    try {
      return (await this.load(connectionId, portfolioId, "1d", now)).performance;
    } catch (error) {
      this.logger.warn(`Depot change of today from Scalable failed: ${error instanceof Error ? error.message : "unknown error"}`);

      return null;
    }
  }

  /** Reads every chart once, so the screens find them in the cache. A failure stops the rest and is the caller's to log. */
  async warm(connectionId: string, portfolioId: string, now = new Date()): Promise<void> {
    for (const timeframe of ["1d", ...Object.values(TIMEFRAMES)] as ChartTimeframe[]) await this.load(connectionId, portfolioId, timeframe, now);
  }

  private load(connectionId: string, portfolioId: string, timeframe: ChartTimeframe, now: Date): Promise<Loaded> {
    return this.cache.get(`${connectionId}:${timeframe}`, () => this.fromScalable(connectionId, portfolioId, timeframe), now.getTime());
  }

  private async fromScalable(connectionId: string, portfolioId: string, timeframe: ChartTimeframe): Promise<Loaded> {
    const timeZone = this.config.get("APP_TIME_ZONE", { infer: true });

    await this.runner.runJson(connectionId, "selectPortfolio", { portfolioId });

    const answer = await this.runner.runJson(connectionId, "chart", { timeframe });
    // The last value of a day wins, a chart with several points a day stays one point per day.
    const byDay = new Map(mapChart(answer).map((point) => [dayKey(point.at, timeZone), point.valueCents]));

    return {
      performance: mapChartReturn(answer),
      points: [...byDay].map(([day, totalCents]) => ({ day, totalCents })).sort((a, b) => a.day.localeCompare(b.day))
    };
  }

  private async fromSnapshots(userId: string, range: ChartRange, now: Date): Promise<SnapshotPoint[]> {
    const today = dayKey(now, this.config.get("APP_TIME_ZONE", { infer: true }));
    const rows = await this.prisma.financeSnapshot.findMany({ select: { day: true, depotCents: true }, where: { userId } });

    return pointsForRange(rows.map((row) => ({ day: row.day, totalCents: Number(row.depotCents) })), range, today);
  }
}
