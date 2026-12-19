import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { TtlCache } from "../common/ttl-cache";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { ChartRange, SnapshotPoint, dayKey, pointsForRange } from "./finance-snapshot";
import { ChartTimeframe } from "./scalable/read-commands";
import { mapChart } from "./scalable/scalable-mapper";
import { ScRunner } from "./scalable/sc-runner";

const CACHE_MS = 15 * 60 * 1000;
const CACHE_ENTRIES = 50;
const TIMEFRAMES: Record<ChartRange, ChartTimeframe> = { "1J": "1y", "1M": "1m", "1W": "7d", "6M": "6m" };

export type DepotChart = { points: SnapshotPoint[]; source: "scalable" | "snapshots" };

/**
 * The depot chart. The CLI draws it from Scalable's own history, which is better than our daily snapshots, but it is
 * slow and limited, so the answer is cached and our own snapshots take over when the CLI fails.
 */
@Injectable()
export class FinanceChartService {
  private readonly logger = new Logger(FinanceChartService.name);
  private readonly cache = new TtlCache<SnapshotPoint[]>(CACHE_MS, CACHE_ENTRIES);

  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: ScRunner,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  async get(userId: string, connectionId: string, portfolioId: string | null, range: ChartRange, now = new Date()): Promise<DepotChart> {
    if (portfolioId) {
      try {
        const points = await this.cache.get(`${connectionId}:${range}`, () => this.fromScalable(connectionId, portfolioId, range), now.getTime());

        if (points.length > 1) return { points, source: "scalable" };
      } catch (error) {
        this.logger.warn(`Depot chart from Scalable failed: ${error instanceof Error ? error.message : "unknown error"}`);
      }
    }

    return { points: await this.fromSnapshots(userId, range, now), source: "snapshots" };
  }

  private async fromScalable(connectionId: string, portfolioId: string, range: ChartRange): Promise<SnapshotPoint[]> {
    const timeZone = this.config.get("APP_TIME_ZONE", { infer: true });

    await this.runner.runJson(connectionId, "selectPortfolio", { portfolioId });

    const points = mapChart(await this.runner.runJson(connectionId, "chart", { timeframe: TIMEFRAMES[range] }));
    // The last value of a day wins, a chart with several points a day stays one point per day.
    const byDay = new Map(points.map((point) => [dayKey(point.at, timeZone), point.valueCents]));

    return [...byDay].map(([day, totalCents]) => ({ day, totalCents })).sort((a, b) => a.day.localeCompare(b.day));
  }

  private async fromSnapshots(userId: string, range: ChartRange, now: Date): Promise<SnapshotPoint[]> {
    const today = dayKey(now, this.config.get("APP_TIME_ZONE", { infer: true }));
    const rows = await this.prisma.financeSnapshot.findMany({ select: { day: true, depotCents: true }, where: { userId } });

    return pointsForRange(rows.map((row) => ({ day: row.day, totalCents: Number(row.depotCents) })), range, today);
  }
}
