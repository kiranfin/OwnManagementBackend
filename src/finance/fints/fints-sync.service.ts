import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FinanceAccount, FinanceConnection } from "@prisma/client";
import { AppEnv } from "../../config/env.validation";
import { PrismaService } from "../../prisma/prisma.service";
import { FinanceBook } from "../finance-book.service";
import { FinanceCrypto } from "../finance-crypto";
import { toJson } from "../finance-state";
import { FINTS_FIRST_IMPORT_DAYS, FINTS_REFRESH_DAYS } from "../finance.constants";
import { Flow, chain, guard, toFlow } from "./fints-flow";
import { mapBookings } from "./fints-mapper";
import { FintsBalance, FintsBooking, ReadonlyFints } from "./readonly-fints";
import { readFintsState } from "../finance-state";

const DAY_MS = 24 * 60 * 60 * 1000;
const done: Flow<void> = { data: undefined, status: "done" };

/** Reads balances and bookings of a bank connection. A bank that asks for the push approval turns the sync into a waiting flow. */
@Injectable()
export class FintsSyncService {
  private readonly logger = new Logger(FintsSyncService.name);
  private readonly starting = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FinanceCrypto,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly book: FinanceBook
  ) {}

  /** Never throws. A background run (`interactive` false) does not wait for an approval, the person is notified instead. */
  async sync(connection: FinanceConnection, interactive: boolean, now = new Date()): Promise<Flow<void>> {
    if (this.starting.has(connection.id)) return { message: "Es läuft schon ein Abruf.", status: "failed" };

    this.starting.add(connection.id);

    try {
      const flow = await guard(
        () => this.start(connection, now),
        (message, error) => this.fail(connection.id, message, error, now)
      );

      if (flow.status === "approval") await this.book.markNeedsApproval(connection, now, !interactive);

      return flow;
    } finally {
      this.starting.delete(connection.id);
    }
  }

  private async start(connection: FinanceConnection, now: Date): Promise<Flow<void>> {
    const productId = this.config.get("FINTS_PRODUCT_ID", { infer: true });
    const productVersion = this.config.get("FINTS_PRODUCT_VERSION", { infer: true });

    if (!productId || !productVersion || !connection.secretCipher) throw new ServiceUnavailableException("FinTS is not set up on the server");

    const { loginName, pin } = this.crypto.decryptSecret(connection.secretCipher);
    const state = readFintsState(connection.state);
    const fints = await ReadonlyFints.open({ bankUrl: state.bankUrl, bankingInformation: state.bankingInformation, blz: state.blz, loginName, pin, productId, productVersion, tanMethodId: state.tanMethodId });
    const accounts = await this.prisma.financeAccount.findMany({ orderBy: { createdAt: "asc" }, where: { connectionId: connection.id, visible: true } });
    const known = await this.prisma.financeTransaction.count({ where: { account: { connectionId: connection.id } } });
    const days = known > 0 ? FINTS_REFRESH_DAYS : FINTS_FIRST_IMPORT_DAYS;
    const from = new Date(now.getTime() - days * DAY_MS);
    let flow = done;

    for (const account of accounts) flow = await chain(flow, () => this.syncAccount(fints, account, from, now));

    return chain(flow, async () => {
      await this.prisma.financeConnection.update({ data: { state: toJson({ ...state, bankingInformation: fints.bankingInformation }) }, where: { id: connection.id } });
      await this.book.markSuccess(connection.id, now);
      await this.book.recordSnapshot(connection.userId, now);

      return done;
    });
  }

  private async syncAccount(fints: ReadonlyFints, account: FinanceAccount, from: Date, to: Date): Promise<Flow<void>> {
    const balance = toFlow(await fints.getBalance(account.externalId), (reference) => fints.getBalanceWithTan(reference));

    return chain(balance, async (value) => {
      await this.saveBalance(account, value, to);

      const bookings = toFlow(await fints.getBookings(account.externalId, from, to), (reference) => fints.getBookingsWithTan(reference));

      return chain(bookings, async (rows) => {
        await this.saveBookings(account, rows);

        return done;
      });
    });
  }

  private async saveBalance(account: FinanceAccount, balance: FintsBalance | null, now: Date): Promise<void> {
    // A bank that sends no balance leaves the last known one in place, it is not zero.
    if (!balance) return;

    await this.prisma.financeAccount.update({ data: { balanceAt: now, balanceCents: BigInt(Math.round(balance.value * 100)) }, where: { id: account.id } });
  }

  private async saveBookings(account: FinanceAccount, bookings: FintsBooking[]): Promise<void> {
    const rows = mapBookings(bookings).map((row) => ({ ...row, accountId: account.id, amountCents: BigInt(row.amountCents) }));

    if (rows.length > 0) await this.prisma.financeTransaction.createMany({ data: rows, skipDuplicates: true });
  }

  private async fail(connectionId: string, message: string, error: unknown, now: Date): Promise<void> {
    // The library's own text can name the bank's answer, so only the message and the connection id are logged.
    this.logger.warn(`FinTS sync of ${connectionId} failed: ${error instanceof Error ? error.message : message}`);

    const connection = await this.prisma.financeConnection.findUnique({ where: { id: connectionId } });

    if (connection) await this.book.markFailure(connection, message, now);
  }
}
