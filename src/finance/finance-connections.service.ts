import { HttpException, HttpStatus, Injectable, NotFoundException } from "@nestjs/common";
import { FinanceConnection, FinanceConnectionKind, FinanceConnectionStatus } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { FintsDialogStore } from "./fints/fints-dialog.store";
import { FlowAnswer, present } from "./fints/flow-answer";
import { FinanceSyncService } from "./finance-sync.service";
import { AccountView, ConnectionView, toAccountView, toConnectionView } from "./finance-views";
import { MANUAL_SYNC_COOLDOWN_MS } from "./finance.constants";
import { ScRunner } from "./scalable/sc-runner";

export type ConnectionWithAccounts = ConnectionView & { accounts: AccountView[] };

/** The list of connections and what a person can do with one: show accounts, read now, remove. */
@Injectable()
export class FinanceConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: FinanceSyncService,
    private readonly store: FintsDialogStore,
    private readonly runner: ScRunner
  ) {}

  async list(userId: string): Promise<ConnectionWithAccounts[]> {
    const connections = await this.prisma.financeConnection.findMany({ include: { accounts: { orderBy: { createdAt: "asc" } } }, orderBy: { createdAt: "asc" }, where: { userId } });

    return connections.map((connection) => ({ ...toConnectionView(connection), accounts: connection.accounts.map((account) => toAccountView(account, connection)) }));
  }

  /** Shows exactly these accounts, hides the rest of the connection and reads in the background. */
  async setVisible(userId: string, connectionId: string, visibleIds: string[]): Promise<ConnectionWithAccounts> {
    const connection = await this.owned(userId, connectionId);
    const known = await this.prisma.financeAccount.findMany({ select: { id: true }, where: { connectionId: connection.id } });
    const wanted = new Set(visibleIds);

    await this.prisma.$transaction(known.map((account) => this.prisma.financeAccount.update({ data: { visible: wanted.has(account.id) }, where: { id: account.id } })));
    this.sync.syncInBackground(connection);

    return (await this.list(userId)).find((entry) => entry.id === connection.id) as ConnectionWithAccounts;
  }

  /**
   * Reads now. Within 5 minutes of the last read this answers 429, unless the connection needs the person anyway
   * (approval, login, error), then trying again must always be possible.
   */
  async syncNow(userId: string, connectionId: string, now = new Date()): Promise<FlowAnswer<void>> {
    const connection = await this.owned(userId, connectionId);
    const recent = connection.lastAttemptAt && now.getTime() - connection.lastAttemptAt.getTime() < MANUAL_SYNC_COOLDOWN_MS;

    if (recent && connection.status === FinanceConnectionStatus.OK) {
      throw new HttpException("Der Stand wurde gerade erst abgerufen. Bitte warte ein paar Minuten.", HttpStatus.TOO_MANY_REQUESTS);
    }

    const flow = await this.sync.sync(connection, true, now);

    return present(this.store, userId, flow);
  }

  /** Deletes the connection with its accounts and bookings, the encrypted login and the CLI session folder. */
  async remove(userId: string, connectionId: string): Promise<{ success: true }> {
    const connection = await this.owned(userId, connectionId);

    await this.prisma.financeConnection.delete({ where: { id: connection.id } });

    if (connection.kind === FinanceConnectionKind.SCALABLE) await this.runner.removeFolder(connection.id);

    // Without any connection left the history of totals would describe accounts that are gone.
    if ((await this.prisma.financeConnection.count({ where: { userId } })) === 0) await this.prisma.financeSnapshot.deleteMany({ where: { userId } });

    return { success: true };
  }

  async owned(userId: string, connectionId: string): Promise<FinanceConnection> {
    const connection = await this.prisma.financeConnection.findFirst({ where: { id: connectionId, userId } });

    if (!connection) throw new NotFoundException("Diese Verbindung gibt es nicht.");

    return connection;
  }
}
