import type { BankAccount, BankingInformation, ClientResponse, FinTSClient, FinTSConfig } from "lib-fints";

/**
 * The only file that imports `lib-fints`. It exposes balance and statement reads (plus the synchronisation that
 * finds the accounts) and nothing else, so no transfer or order can be built from the rest of the backend.
 * `lib-fints` is an ES module while the backend is CommonJS, so it is loaded with a dynamic import.
 */

/** Everything needed to open a dialog with a bank. The PIN lives in memory only for the length of one call chain. */
export type FintsLogin = {
  productId: string;
  productVersion: string;
  bankUrl: string;
  blz: string;
  loginName: string;
  pin: string;
  /** Saved answer of an earlier synchronisation; leave out on the first connect. */
  bankingInformation?: BankingInformation;
  tanMethodId?: number;
};

/** The saved answer of a synchronisation, kept so the next session needs no new one. */
export type FintsBankingInformation = BankingInformation;

export type FintsTanMethod = { id: number; name: string; decoupled: boolean };

export type FintsAccount = {
  /** Account number and sub account id, stable per account and enough to find it again. */
  externalId: string;
  name: string;
  iban: string | null;
  currency: string;
  /** Account type as the bank reports it, for example `CheckingAccount`. */
  type: string;
};

export type FintsBalance = { value: number; currency: string; date: Date };

export type FintsBooking = {
  bookingDate: Date;
  valueDate: Date;
  /** Signed, negative for money that left the account. */
  amount: number;
  remoteName: string | null;
  purpose: string | null;
  bookingText: string | null;
};

export type FintsSupport = { transId: string; versions: number[] };

/** One step of a bank dialog: finished, waiting for the push approval on the phone, or failed. */
export type FintsStep<T> =
  | { status: "done"; data: T }
  | { status: "needs_approval"; tanReference: string; challenge: string }
  | { status: "failed"; message: string };

const SUPPORT_TRANS_IDS = ["HKSAL", "HKCAZ", "HKKAZ"];

type FintsLib = typeof import("lib-fints");

// TypeScript turns `import()` into `require()` in a CommonJS build, and the package only exports an `import`
// condition. Building the call from a string keeps a real dynamic import, which works from CommonJS.
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const importEsm = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<FintsLib>;

async function loadLib(): Promise<FintsLib> {
  return importEsm("lib-fints");
}

function stepOf<T>(response: ClientResponse, read: () => T): FintsStep<T> {
  if (response.requiresTan) {
    return { challenge: response.tanChallenge ?? "", status: "needs_approval", tanReference: response.tanReference ?? "" };
  }

  if (!response.success) {
    const answers = response.bankAnswers.map((answer) => answer.text).filter(Boolean);
    const message = response.error?.message ?? (answers.length > 0 ? answers.join(" ") : "The bank refused the request");
    return { message, status: "failed" };
  }

  return { data: read(), status: "done" };
}

function accountId(account: { accountNumber: string; subAccountId?: string }): string {
  return `${account.accountNumber}:${account.subAccountId ?? ""}`;
}

function toFintsAccount(account: BankAccount): FintsAccount {
  return {
    currency: account.currency,
    externalId: accountId(account),
    iban: account.iban ?? null,
    name: account.product ?? account.accountNumber,
    type: String(account.accountType)
  };
}

/** One bank connection. Keep the instance between `needs_approval` and the follow up call, the dialog lives in it. */
export class ReadonlyFints {
  private constructor(
    private readonly config: FinTSConfig,
    private readonly client: FinTSClient
  ) {}

  static async open(login: FintsLogin): Promise<ReadonlyFints> {
    const lib = await loadLib();
    const config = login.bankingInformation
      ? lib.FinTSConfig.fromBankingInformation(login.productId, login.productVersion, login.bankingInformation, login.loginName, login.pin, login.tanMethodId)
      : lib.FinTSConfig.forFirstTimeUse(login.productId, login.productVersion, login.bankUrl, login.blz, login.loginName, login.pin);
    // Without it a later answer of the bank could point the PIN to another address.
    config.followBankEndpoint = false;
    lib.HttpClient.timeoutMs = 30_000;
    return new ReadonlyFints(config, new lib.FinTSClient(config));
  }

  /** The banking information to save for the next session. It changes with every dialog, so read it after each one. */
  get bankingInformation(): BankingInformation {
    return this.config.bankingInformation;
  }

  get tanMethodId(): number | null {
    return this.config.tanMethodId ?? null;
  }

  tanMethods(): FintsTanMethod[] {
    return this.config.availableTanMethods.map((method) => ({ decoupled: method.isDecoupled, id: method.id, name: method.name }));
  }

  selectTanMethod(id: number): void {
    this.client.selectTanMethod(id);
  }

  /** What the bank allows for the read orders the module uses, with the versions it offers. */
  support(): FintsSupport[] {
    const allowed = this.config.bankingInformation.bpd?.allowedTransactions ?? [];
    return SUPPORT_TRANS_IDS.map((transId) => ({ transId, versions: allowed.find((entry) => entry.transId === transId)?.versions ?? [] }));
  }

  accounts(): FintsAccount[] {
    return (this.config.bankingInformation.upd?.bankAccounts ?? []).map(toFintsAccount);
  }

  async synchronize(): Promise<FintsStep<FintsAccount[]>> {
    return stepOf(await this.client.synchronize(), () => this.accounts());
  }

  async synchronizeWithTan(tanReference: string): Promise<FintsStep<FintsAccount[]>> {
    return stepOf(await this.client.synchronizeWithTan(tanReference), () => this.accounts());
  }

  async getBalance(externalId: string): Promise<FintsStep<FintsBalance | null>> {
    const response = await this.client.getAccountBalance(this.find(externalId));
    return stepOf(response, () => balanceOf(response.balance));
  }

  async getBalanceWithTan(tanReference: string): Promise<FintsStep<FintsBalance | null>> {
    const response = await this.client.getAccountBalanceWithTan(tanReference);
    return stepOf(response, () => balanceOf(response.balance));
  }

  async getBookings(externalId: string, from: Date, to: Date): Promise<FintsStep<FintsBooking[]>> {
    return this.bookingsOf(await this.client.getAccountStatements(this.find(externalId), from, to, true));
  }

  async getBookingsWithTan(tanReference: string): Promise<FintsStep<FintsBooking[]>> {
    return this.bookingsOf(await this.client.getAccountStatementsWithTan(tanReference));
  }

  private bookingsOf(response: Awaited<ReturnType<FinTSClient["getAccountStatements"]>>): FintsStep<FintsBooking[]> {
    return stepOf(response, () =>
      response.statements.flatMap((statement) =>
        statement.transactions.map((transaction) => ({
          amount: transaction.amount,
          bookingDate: transaction.entryDate,
          bookingText: transaction.bookingText ?? null,
          purpose: transaction.purpose ?? null,
          remoteName: transaction.remoteName ?? null,
          valueDate: transaction.valueDate
        }))
      )
    );
  }

  private find(externalId: string): BankAccount {
    const account = (this.config.bankingInformation.upd?.bankAccounts ?? []).find((candidate) => accountId(candidate) === externalId);

    if (!account) throw new Error("Unknown account of this bank connection");

    return account;
  }
}

function balanceOf(balance: { balance: number; currency: string; date: Date } | undefined): FintsBalance | null {
  return balance ? { currency: balance.currency, date: balance.date, value: balance.balance } : null;
}
