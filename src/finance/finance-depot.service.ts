import { Injectable, NotFoundException } from "@nestjs/common";
import { FinanceAccountKind, FinanceHolding } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { FinanceChartService } from "./finance-chart.service";
import { depotDayChange, depotGain, holdingGain } from "./finance-depot-math";
import { ChartRange, SnapshotPoint, deltaBpOf, deltaOf } from "./finance-snapshot";
import { AccountView, ConnectionView, centsOf, toAccountView, toConnectionView } from "./finance-views";
import { readScalableState } from "./finance-state";

export type HoldingView = {
  accountId: string;
  costCents: number | null;
  dayChangeBp: number | null;
  gain: { bp: number; cents: number } | null;
  id: string;
  isin: string;
  name: string;
  quantity: string;
  sharePercent: number;
  valueCents: number | null;
};

export type SavingsPlanView = { amountCents: number; id: string; interval: string; isin: string; name: string; nextDate: Date | null };

export type DepotView = {
  account: AccountView;
  cash: AccountView | null;
  chart: { deltaBp: number | null; deltaCents: number | null; points: SnapshotPoint[]; range: ChartRange; source: "scalable" | "snapshots" };
  connection: ConnectionView;
  dayChange: { bp: number; cents: number } | null;
  gain: { bp: number; cents: number } | null;
  holdings: HoldingView[];
  savingsPlans: SavingsPlanView[];
};

function toHoldingView(holding: FinanceHolding, depotValue: number): HoldingView {
  const valueCents = centsOf(holding.valueCents);
  const costCents = centsOf(holding.costCents);

  return {
    accountId: holding.accountId,
    costCents,
    dayChangeBp: holding.dayChangeBp,
    gain: holdingGain({ costCents, dayChangeBp: holding.dayChangeBp, valueCents }),
    id: holding.id,
    isin: holding.isin,
    name: holding.name,
    quantity: holding.quantity.toString(),
    sharePercent: depotValue > 0 && valueCents !== null ? Math.round((valueCents / depotValue) * 100) : 0,
    valueCents
  };
}

/** The Scalable depot: value, change, chart, positions, cash and savings plans. Reading only. */
@Injectable()
export class FinanceDepotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly charts: FinanceChartService
  ) {}

  async get(userId: string, range: ChartRange, now = new Date()): Promise<DepotView> {
    const depot = await this.prisma.financeAccount.findFirst({
      include: { connection: true, holdings: { orderBy: { valueCents: "desc" } }, savingsPlans: { orderBy: { amountCents: "desc" } } },
      where: { kind: FinanceAccountKind.DEPOT, userId, visible: true }
    });

    if (!depot) throw new NotFoundException("Es ist kein Depot verbunden.");

    const cash = await this.prisma.financeAccount.findFirst({ where: { connectionId: depot.connectionId, kind: FinanceAccountKind.CASH, visible: true } });
    const portfolioId = readScalableState(depot.connection.state).portfolioId;
    const chart = await this.charts.get(userId, depot.connectionId, portfolioId, range, now);
    const today = portfolioId ? await this.charts.today(depot.connectionId, portfolioId, now) : null;
    const value = centsOf(depot.balanceCents) ?? 0;
    const values = depot.holdings.map((holding) => ({ costCents: centsOf(holding.costCents), dayChangeBp: holding.dayChangeBp, valueCents: centsOf(holding.valueCents) }));

    return {
      account: toAccountView(depot, depot.connection),
      cash: cash ? toAccountView(cash, depot.connection) : null,
      chart: { deltaBp: chart.performance?.bp ?? deltaBpOf(chart.points), deltaCents: chart.performance?.cents ?? deltaOf(chart.points), points: chart.points, range, source: chart.source },
      connection: toConnectionView(depot.connection),
      dayChange: today ?? depotDayChange(values),
      gain: depotGain(values),
      holdings: depot.holdings.map((holding) => toHoldingView(holding, value)),
      savingsPlans: depot.savingsPlans.map((plan) => ({ amountCents: Number(plan.amountCents), id: plan.id, interval: plan.interval, isin: plan.isin, name: plan.name, nextDate: plan.nextDate }))
    };
  }

  async getHolding(userId: string, holdingId: string): Promise<HoldingView> {
    const holding = await this.prisma.financeHolding.findFirst({ include: { account: true }, where: { account: { userId }, id: holdingId } });

    if (!holding) throw new NotFoundException("Diese Position gibt es nicht.");

    return toHoldingView(holding, centsOf(holding.account.balanceCents) ?? 0);
  }
}
