import { FinanceAccount, FinanceAccountKind, FinanceConnection, FinanceConnectionKind, FinanceConnectionStatus, FinanceTransaction } from "@prisma/client";

/** Amounts leave the API as whole numbers of cents. A BigInt column fits a JSON number for any real balance. */
export const centsOf = (value: bigint | null): number | null => (value === null ? null : Number(value));

export type AccountView = {
  balanceAt: Date | null;
  balanceCents: number | null;
  connectionId: string;
  currency: string;
  ibanMasked: string | null;
  id: string;
  institution: string;
  kind: FinanceAccountKind;
  name: string;
  visible: boolean;
};

export type TransactionView = {
  accountId: string;
  amountCents: number;
  bookingDate: Date;
  counterparty: string | null;
  id: string;
  kind: string | null;
  pending: boolean;
  purpose: string | null;
  valueDate: Date | null;
};

export type ConnectionView = {
  expiresAt: Date | null;
  id: string;
  institution: string;
  kind: FinanceConnectionKind;
  lastError: string | null;
  lastSuccessAt: Date | null;
  status: FinanceConnectionStatus;
};

type StateOwner = Pick<FinanceConnection, "kind" | "state">;

/** "Scalable Capital" or the name the bank gave in its parameters. Read from the state without parsing all of it. */
export function institutionOf(connection: StateOwner): string {
  if (connection.kind === FinanceConnectionKind.SCALABLE) return "Scalable Capital";

  const state = connection.state;
  const name = typeof state === "object" && state !== null && !Array.isArray(state) ? state.bankName : null;

  return typeof name === "string" && name !== "" ? name : "Bank";
}

export function toAccountView(account: FinanceAccount, connection: StateOwner): AccountView {
  return {
    balanceAt: account.balanceAt,
    balanceCents: centsOf(account.balanceCents),
    connectionId: account.connectionId,
    currency: account.currency,
    ibanMasked: account.ibanMasked,
    id: account.id,
    institution: institutionOf(connection),
    kind: account.kind,
    name: account.name,
    visible: account.visible
  };
}

export function toTransactionView(transaction: FinanceTransaction): TransactionView {
  return {
    accountId: transaction.accountId,
    amountCents: Number(transaction.amountCents),
    bookingDate: transaction.bookingDate,
    counterparty: transaction.counterparty,
    id: transaction.id,
    kind: transaction.kind,
    pending: transaction.pending,
    purpose: transaction.purpose,
    valueDate: transaction.valueDate
  };
}

export function toConnectionView(connection: FinanceConnection): ConnectionView {
  return {
    expiresAt: connection.expiresAt,
    id: connection.id,
    institution: institutionOf(connection),
    kind: connection.kind,
    lastError: connection.lastError,
    lastSuccessAt: connection.lastSuccessAt,
    status: connection.status
  };
}
