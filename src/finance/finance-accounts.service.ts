import { Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { AppEnv } from "../config/env.validation";
import { daysInMonth, fromWallTime, toWallTime } from "../common/zoned-time";
import { PrismaService } from "../prisma/prisma.service";
import { AccountView, TransactionView, centsOf, toAccountView, toTransactionView } from "./finance-views";

const PAGE_SIZE = 30;

export type MonthView = { daysLeft: number; incomeCents: number; month: string; netCents: number; spentCents: number };
export type TransactionPage = { items: TransactionView[]; nextCursor: string | null };

/** One account: its header with the month so far, its bookings page by page, one booking. Always through the user's own accounts. */
@Injectable()
export class FinanceAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  async get(userId: string, accountId: string, now = new Date()): Promise<{ account: AccountView; month: MonthView }> {
    const account = await this.prisma.financeAccount.findFirst({ include: { connection: true }, where: { id: accountId, userId } });

    if (!account) throw new NotFoundException("Dieses Konto gibt es nicht.");

    return { account: toAccountView(account, account.connection), month: await this.month(accountId, now) };
  }

  /** Newest first. `direction` "newer" walks back up from a cursor, the answer is still newest first. */
  async listTransactions(userId: string, accountId: string, query: { cursor?: string; direction?: "newer" | "older"; q?: string }): Promise<TransactionPage> {
    await this.get(userId, accountId);

    const newer = query.direction === "newer" && query.cursor !== undefined;
    const search = query.q?.trim();
    const where: Prisma.FinanceTransactionWhereInput = {
      accountId,
      ...(search ? { OR: [{ counterparty: { contains: search, mode: "insensitive" } }, { purpose: { contains: search, mode: "insensitive" } }] } : {})
    };
    const rows = await this.prisma.financeTransaction.findMany({
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: newer ? [{ bookingDate: "asc" }, { id: "asc" }] : [{ bookingDate: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1,
      where
    });
    const page = rows.slice(0, PAGE_SIZE);
    const ordered = newer ? page.reverse() : page;

    return { items: ordered.map(toTransactionView), nextCursor: rows.length > PAGE_SIZE ? (newer ? ordered[0].id : ordered[ordered.length - 1].id) : null };
  }

  async getTransaction(userId: string, transactionId: string): Promise<TransactionView> {
    const transaction = await this.prisma.financeTransaction.findFirst({ where: { account: { userId }, id: transactionId } });

    if (!transaction) throw new NotFoundException("Diesen Umsatz gibt es nicht.");

    return toTransactionView(transaction);
  }

  /** Income and spending of the current calendar month on the clock of the app. */
  private async month(accountId: string, now: Date): Promise<MonthView> {
    const timeZone = this.config.get("APP_TIME_ZONE", { infer: true });
    const wall = toWallTime(now, timeZone);
    const start = fromWallTime({ day: 1, hour: 0, millisecond: 0, minute: 0, month: wall.month, second: 0, year: wall.year }, timeZone);
    const next = fromWallTime({ day: 1, hour: 0, millisecond: 0, minute: 0, month: wall.month === 12 ? 1 : wall.month + 1, second: 0, year: wall.month === 12 ? wall.year + 1 : wall.year }, timeZone);
    const range = { accountId, bookingDate: { gte: start, lt: next } };
    const [income, spent] = await Promise.all([
      this.prisma.financeTransaction.aggregate({ _sum: { amountCents: true }, where: { ...range, amountCents: { gt: 0 } } }),
      this.prisma.financeTransaction.aggregate({ _sum: { amountCents: true }, where: { ...range, amountCents: { lt: 0 } } })
    ]);
    const incomeCents = centsOf(income._sum.amountCents) ?? 0;
    const spentCents = Math.abs(centsOf(spent._sum.amountCents) ?? 0);

    return {
      daysLeft: daysInMonth(wall.year, wall.month) - wall.day,
      incomeCents,
      month: `${wall.year}-${String(wall.month).padStart(2, "0")}`,
      netCents: incomeCents - spentCents,
      spentCents
    };
  }
}
