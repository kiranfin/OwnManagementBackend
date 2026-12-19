import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FinanceAccountKind } from "@prisma/client";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { depotDayChange } from "./finance-depot-math";
import { CHART_RANGES, ChartRange, SnapshotPoint, dayKey, deltaOf, pointsForRange, shiftDay, withLiveTotal } from "./finance-snapshot";
import { AccountView, ConnectionView, TransactionView, centsOf, toAccountView, toConnectionView, toTransactionView } from "./finance-views";
import { SNAPSHOT_HISTORY_DAYS } from "./finance.constants";

const RECENT_COUNT = 4;
/** Accounts whose bookings are listed under "Letzte Umsätze". The depot's orders belong to the depot screen. */
const MONEY_KINDS: FinanceAccountKind[] = [FinanceAccountKind.GIRO, FinanceAccountKind.SAVINGS, FinanceAccountKind.CARD];

export type OverviewAccount = AccountView & { dayChange: { bp: number; cents: number } | null; sharePercent: number };
export type RangeView = { deltaCents: number | null; points: SnapshotPoint[] };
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
    private readonly config: ConfigService<AppEnv, true>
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

    return {
      accounts: accounts.map(({ account, connection }) => ({
        ...toAccountView(account, connection),
        dayChange: account.kind === FinanceAccountKind.DEPOT ? depotDayChange(account.holdings.map((holding) => ({ costCents: centsOf(holding.costCents), dayChangeBp: holding.dayChangeBp, valueCents: centsOf(holding.valueCents) }))) : null,
        sharePercent: totalCents > 0 ? Math.round(((centsOf(account.balanceCents) ?? 0) / totalCents) * 100) : 0
      })),
      asOf: connections.reduce<Date | null>((latest, connection) => (connection.lastSuccessAt && (!latest || connection.lastSuccessAt > latest) ? connection.lastSuccessAt : latest), null),
      connections: connections.map(toConnectionView),
      ranges: Object.fromEntries(
        CHART_RANGES.map((range) => {
          const rangePoints = pointsForRange(points, range, today);

          return [range, { deltaCents: deltaOf(rangePoints), points: rangePoints }];
        })
      ) as Record<ChartRange, RangeView>,
      recent: recent.map(toTransactionView),
      totalCents
    };
  }
}
