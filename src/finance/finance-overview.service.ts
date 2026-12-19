import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FinanceAccount, FinanceAccountKind, FinanceConnection } from "@prisma/client";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { FinanceChartService } from "./finance-chart.service";
import { depotDayChange } from "./finance-depot-math";
import { readScalableState } from "./finance-state";
import { CHART_RANGES, ChartRange, SnapshotPoint, dayKey, deltaBpOf, deltaOf, pointsForRange, shiftDay, withLiveTotal } from "./finance-snapshot";
import { AccountView, ConnectionView, TransactionView, centsOf, toAccountView, toConnectionView, toTransactionView } from "./finance-views";
import { SNAPSHOT_HISTORY_DAYS } from "./finance.constants";

const RECENT_COUNT = 4;
/** Accounts whose bookings are listed under "Letzte Umsätze". The depot's orders belong to the depot screen. */
const MONEY_KINDS: FinanceAccountKind[] = [FinanceAccountKind.GIRO, FinanceAccountKind.SAVINGS, FinanceAccountKind.CARD];

export type OverviewAccount = AccountView & { dayChange: { bp: number; cents: number } | null; sharePercent: number };
export type RangeView = { deltaBp: number | null; deltaCents: number | null; points: SnapshotPoint[] };
export type OverviewView = {
  accounts: OverviewAccount[];
  asOf: Date | null;
  connections: ConnectionView[];
  ranges: Record<ChartRange, RangeView>;
  recent: TransactionView[];
  totalCents: number;
};

/** Everything the Finanzen screen shows, per user. Nothing here is shared in a household. */
@Injectable()
export class FinanceOverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly charts: FinanceChartService
  ) {}

  async get(userId: string, now = new Date()): Promise<OverviewView> {
    const today = dayKey(now, this.config.get("APP_TIME_ZONE", { infer: true }));
    const [connections, snapshots, recent] = await Promise.all([
      this.prisma.financeConnection.findMany({ include: { accounts: { include: { holdings: true }, orderBy: { createdAt: "asc" }, where: { visible: true } } }, orderBy: { createdAt: "asc" }, where: { userId } }),
      this.prisma.financeSnapshot.findMany({ select: { day: true, totalCents: true }, where: { day: { gte: shiftDay(today, -SNAPSHOT_HISTORY_DAYS) }, userId } }),
      this.prisma.financeTransaction.findMany({ orderBy: [{ bookingDate: "desc" }, { id: "desc" }], take: RECENT_COUNT, where: { account: { kind: { in: MONEY_KINDS }, userId, visible: true } } })
    ]);
    const accounts = connections.flatMap((connection) => connection.accounts.map((account) => ({ account, connection })));
    const totalCents = accounts.reduce((sum, { account }) => sum + (centsOf(account.balanceCents) ?? 0), 0);
    const points = withLiveTotal(snapshots.map((row) => ({ day: row.day, totalCents: Number(row.totalCents) })), today, totalCents);
    const depot = accounts.find(({ account }) => account.kind === FinanceAccountKind.DEPOT)?.connection ?? null;
    const dayChange = depot ? await this.depotToday(depot, now) : null;
    const ranges = await this.rangeViews(userId, depot, accounts, points, totalCents, today, now);

    return {
      accounts: accounts.map(({ account, connection }) => ({
        ...toAccountView(account, connection),
        dayChange: account.kind === FinanceAccountKind.DEPOT ? (dayChange ?? depotDayChange(account.holdings.map((holding) => ({ costCents: centsOf(holding.costCents), dayChangeBp: holding.dayChangeBp, valueCents: centsOf(holding.valueCents) })))) : null,
        sharePercent: totalCents > 0 ? Math.round(((centsOf(account.balanceCents) ?? 0) / totalCents) * 100) : 0
      })),
      asOf: connections.reduce<Date | null>((latest, connection) => (connection.lastSuccessAt && (!latest || connection.lastSuccessAt > latest) ? connection.lastSuccessAt : latest), null),
      connections: connections.map(toConnectionView),
      ranges,
      recent: recent.map(toTransactionView),
      totalCents
    };
  }

  private depotToday(connection: FinanceConnection, now: Date) {
    const portfolioId = readScalableState(connection.state).portfolioId;

    return portfolioId ? this.charts.today(connection.id, portfolioId, now) : Promise.resolve(null);
  }

  /**
   * The history of the total. A connected depot brings its own history from Scalable (one value per day, much longer than our
   * snapshots), and what the accounts outside of Scalable hold now is added to each day. The change is the return of the
   * portfolio without deposits, so a savings plan does not look like a gain. Without a depot the snapshots are the history.
   */
  private async rangeViews(
    userId: string,
    depot: FinanceConnection | null,
    accounts: { account: FinanceAccount; connection: FinanceConnection }[],
    snapshotPoints: SnapshotPoint[],
    totalCents: number,
    today: string,
    now: Date
  ): Promise<Record<ChartRange, RangeView>> {
    const portfolioId = depot ? readScalableState(depot.state).portfolioId : null;
    const scalableCents = accounts.filter(({ connection }) => connection.id === depot?.id).reduce((sum, { account }) => sum + (centsOf(account.balanceCents) ?? 0), 0);
    const views = {} as Record<ChartRange, RangeView>;

    for (const range of CHART_RANGES) {
      const chart = depot && portfolioId ? await this.charts.get(userId, depot.id, portfolioId, range, now) : null;

      if (chart?.source === "scalable") {
        const points = withLiveTotal(chart.points.map((point) => ({ day: point.day, totalCents: point.totalCents + totalCents - scalableCents })), today, totalCents);

        views[range] = { deltaBp: chart.performance?.bp ?? deltaBpOf(points), deltaCents: chart.performance?.cents ?? deltaOf(points), points };
      } else {
        const points = pointsForRange(snapshotPoints, range, today);

        views[range] = { deltaBp: deltaBpOf(points), deltaCents: deltaOf(points), points };
      }
    }

    return views;
  }
}
