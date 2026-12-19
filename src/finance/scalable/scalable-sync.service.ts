import { Injectable, Logger } from "@nestjs/common";
import { FinanceAccountKind, FinanceConnection } from "@prisma/client";
import { createHash } from "node:crypto";
import { PrismaService } from "../../prisma/prisma.service";
import { Flow } from "../fints/fints-flow";
import { bookingHash } from "../fints/fints-mapper";
import { FinanceBook } from "../finance-book.service";
import { FinanceChartService } from "../finance-chart.service";
import { readScalableState } from "../finance-state";
import { mapCashBalanceCents, mapHoldings, mapQuoteDayChangeBp, mapSavingsPlans, mapTransactions, ScHolding, ScTransaction } from "./scalable-mapper";
import { isSessionExpired } from "./sc-errors";
import { ScRunner } from "./sc-runner";

const MAX_TRANSACTION_PAGES = 5;
const done: Flow<void> = { data: undefined, status: "done" };
const FAILED = "Scalable lässt sich gerade nicht abrufen. Bitte versuch es später noch einmal.";

const hashOf = (transaction: ScTransaction) =>
  transaction.externalId
    ? createHash("sha256").update(`scalable|${transaction.externalId}`).digest("hex")
    : bookingHash(transaction.bookingDate, transaction.amountCents, transaction.counterparty, transaction.kind, 0);

/** Reads depot, cash, savings plans and bookings with the CLI. Every read also keeps the 24 hour idle window of the session open. */
@Injectable()
export class ScalableSyncService {
  private readonly logger = new Logger(ScalableSyncService.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: ScRunner,
    private readonly book: FinanceBook,
    private readonly charts: FinanceChartService
  ) {}

  /** Never throws. A finished login (`expired`) shows up as status EXPIRED, not as a failure. */
  async sync(connection: FinanceConnection, now = new Date()): Promise<Flow<void>> {
    const portfolioId = readScalableState(connection.state).portfolioId;

    if (!portfolioId) return { message: "Es ist noch kein Depot gewählt.", status: "failed" };

    if (connection.expiresAt && connection.expiresAt <= now) {
      await this.book.markExpired(connection.id, now);
      return { message: "Die Anmeldung bei Scalable ist abgelaufen.", status: "failed" };
    }

    if (this.running.has(connection.id)) return { message: "Es läuft schon ein Abruf.", status: "failed" };

    this.running.add(connection.id);

    try {
      await this.read(connection, portfolioId, now);
      await this.book.markSuccess(connection.id, now);
      await this.book.recordSnapshot(connection.userId, now);
      this.warmCharts(connection.id, portfolioId);

      return done;
    } catch (error) {
      return this.handleFailure(connection, error, now);
    } finally {
      this.running.delete(connection.id);
    }
  }

  /** The charts take a few CLI calls, so the sync does not wait for them: the next time the screens ask, they are in the cache. */
  private warmCharts(connectionId: string, portfolioId: string): void {
    this.charts.warm(connectionId, portfolioId).catch((error: unknown) => {
      this.logger.warn(`Warming the Scalable charts of ${connectionId} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    });
  }

  private async handleFailure(connection: FinanceConnection, error: unknown, now: Date): Promise<Flow<void>> {
    if (isSessionExpired(error)) {
      await this.book.markExpired(connection.id, now);
      return { message: "Die Anmeldung bei Scalable ist abgelaufen.", status: "failed" };
    }

    this.logger.warn(`Scalable sync of ${connection.id} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    await this.book.markFailure(connection, FAILED, now);

    return { message: FAILED, status: "failed" };
  }

  private async read(connection: FinanceConnection, portfolioId: string, now: Date): Promise<void> {
    const id = connection.id;

    // The CLI keeps its own idea of the selected portfolio, so it is set before every read.
    await this.runner.runJson(id, "whoami");
    await this.runner.runJson(id, "selectPortfolio", { portfolioId });

    const cashCents = mapCashBalanceCents(await this.runner.runJson(id, "cashBreakdown"));
    const holdings = await this.withDayChanges(id, mapHoldings(await this.runner.runJson(id, "holdings")));
    const plans = mapSavingsPlans(await this.runner.runJson(id, "savingsPlans"));
    const known = await this.prisma.financeTransaction.count({ where: { account: { connectionId: id } } });
    const transactions = await this.readTransactions(id, known > 0 ? 1 : MAX_TRANSACTION_PAGES);
    const depot = await this.upsertAccount(connection, portfolioId, FinanceAccountKind.DEPOT, "Depot", sumValues(holdings), now);

    await this.upsertAccount(connection, `${portfolioId}:cash`, FinanceAccountKind.CASH, "Verrechnungskonto", cashCents, now);
    await this.replaceHoldings(depot.id, holdings);
    await this.replacePlans(depot.id, plans);
    await this.saveTransactions(depot.id, transactions);
  }

  /** The holdings list has no change of today, the quote of each security does. One failing quote only leaves that one unknown. */
  private async withDayChanges(connectionId: string, holdings: ScHolding[]): Promise<ScHolding[]> {
    const result: ScHolding[] = [];

    for (const holding of holdings) {
      result.push(holding.dayChangeBp === null ? { ...holding, dayChangeBp: await this.dayChangeOf(connectionId, holding.isin) } : holding);
    }

    return result;
  }

  private async dayChangeOf(connectionId: string, isin: string): Promise<number | null> {
    try {
      return mapQuoteDayChangeBp(await this.runner.runJson(connectionId, "quote", { isin }));
    } catch (error) {
      if (isSessionExpired(error)) throw error;

      this.logger.warn(`Quote of a position of ${connectionId} failed: ${error instanceof Error ? error.message : "unknown error"}`);

      return null;
    }
  }

  private async readTransactions(connectionId: string, maxPages: number): Promise<ScTransaction[]> {
    const rows: ScTransaction[] = [];
    let cursor: string | null = null;

    for (let page = 0; page < maxPages; page++) {
      const result = mapTransactions(await this.runner.runJson(connectionId, "transactions", cursor ? { cursor } : {}));

      rows.push(...result.items);
      cursor = result.cursor;

      if (!cursor) break;
    }

    return rows;
  }

  private upsertAccount(connection: FinanceConnection, externalId: string, kind: FinanceAccountKind, name: string, cents: number | null, now: Date) {
    // An unknown balance (null) keeps the last known one instead of writing zero.
    const balance = cents === null ? {} : { balanceAt: now, balanceCents: BigInt(cents) };

    return this.prisma.financeAccount.upsert({
      create: { ...balance, connectionId: connection.id, externalId, kind, name, userId: connection.userId },
      update: balance,
      where: { connectionId_externalId: { connectionId: connection.id, externalId } }
    });
  }

  private async replaceHoldings(accountId: string, holdings: ScHolding[]): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.financeHolding.deleteMany({ where: { accountId } }),
      this.prisma.financeHolding.createMany({
        data: holdings.map((holding) => ({
          accountId,
          costCents: holding.costCents === null ? null : BigInt(holding.costCents),
          dayChangeBp: holding.dayChangeBp,
          isin: holding.isin,
          name: holding.name,
          quantity: holding.quantity,
          valueCents: holding.valueCents === null ? null : BigInt(holding.valueCents)
        })),
        skipDuplicates: true
      })
    ]);
  }

  private async replacePlans(accountId: string, plans: ReturnType<typeof mapSavingsPlans>): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.financeSavingsPlan.deleteMany({ where: { accountId } }),
      this.prisma.financeSavingsPlan.createMany({
        data: plans.map((plan) => ({ accountId, amountCents: BigInt(plan.amountCents), interval: plan.interval, isin: plan.isin, name: plan.name, nextDate: plan.nextDate })),
        skipDuplicates: true
      })
    ]);
  }

  private async saveTransactions(accountId: string, transactions: ScTransaction[]): Promise<void> {
    if (transactions.length === 0) return;

    // A pending order is stored again as it is now, so it turns into its executed form instead of staying pending.
    await this.prisma.financeTransaction.deleteMany({ where: { accountId, pending: true } });
    await this.prisma.financeTransaction.createMany({
      data: transactions.map((transaction) => ({
        accountId,
        amountCents: BigInt(transaction.amountCents),
        bookingDate: transaction.bookingDate,
        counterparty: transaction.counterparty,
        hash: hashOf(transaction),
        kind: transaction.kind,
        pending: transaction.pending
      })),
      skipDuplicates: true
    });
  }
}

/** Sum of the known values. `null` when there is no holding or none of them has a value, which is not the same as zero. */
export function sumValues(holdings: ScHolding[]): number | null {
  const known = holdings.filter((holding) => holding.valueCents !== null);

  return known.length === 0 ? null : known.reduce((sum, holding) => sum + (holding.valueCents ?? 0), 0);
}
