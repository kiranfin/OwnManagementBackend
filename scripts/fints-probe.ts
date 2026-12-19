/**
 * Stage 1 probe: proves that lib-fints talks to the real bank before the finance module is built on it.
 * Run `npm run fints:probe` in a terminal. It asks for the bank code, the FinTS URL, the login name and the PIN
 * (hidden), stores nothing and prints no secrets: only TAN methods, supported orders, masked IBANs, one balance
 * and the number of bookings of the last 30 days.
 */
import { maskIban } from "../src/finance/mask-iban";
import { ReadonlyFints, type FintsAccount, type FintsStep } from "../src/finance/fints/readonly-fints";

const POLL_MS = 3_000;
const APPROVAL_TIMEOUT_MS = 5 * 60 * 1000;
const STATEMENT_DAYS = 30;
const CTRL_C = "\u0003";

/** Reads one line from the terminal in raw mode, so the PIN is never echoed. */
function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    let answer = "";
    process.stdout.write(question);
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding("utf8");

    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === CTRL_C) process.exit(130);

        if (char === "\r" || char === "\n") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(answer.trim());
          return;
        }

        if (char === "\u007f" || char === "\b") {
          answer = answer.slice(0, -1);
        } else {
          answer += char;
          if (!hidden) process.stdout.write(char);
        }
      }
    };

    process.stdin.on("data", onData);
  });
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) throw new Error(`${name} is not set. Put it in the environment or in .env before running the probe.`);

  return value;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Calls `next` again and again until the push approval on the phone is given, then returns the final answer. */
async function untilApproved<T>(first: FintsStep<T>, next: (tanReference: string) => Promise<FintsStep<T>>): Promise<T> {
  let step = first;
  const deadline = Date.now() + APPROVAL_TIMEOUT_MS;

  while (step.status === "needs_approval") {
    if (Date.now() > deadline) throw new Error("No approval within 5 minutes");

    console.log(`  Bitte in der Banking App bestätigen${step.challenge ? `: ${step.challenge}` : ""}`);
    await sleep(POLL_MS);
    step = await next(step.tanReference);
  }

  if (step.status === "failed") throw new Error(step.message);

  return step.data;
}

async function main() {
  const productId = requiredEnv("FINTS_PRODUCT_ID");
  const productVersion = requiredEnv("FINTS_PRODUCT_VERSION");
  const blz = await ask("BLZ: ");
  const bankUrl = await ask("FinTS URL (https): ");
  const loginName = await ask("Anmeldename: ");
  const pin = await ask("PIN (wird nicht angezeigt): ", true);

  const fints = await ReadonlyFints.open({ bankUrl, blz, loginName, pin, productId, productVersion });

  console.log("\n1. Erste Synchronisation (Bankparameter)");
  const first = await fints.synchronize();

  if (first.status === "failed") throw new Error(first.message);

  const methods = fints.tanMethods();
  console.log("\n2. TAN Verfahren");
  for (const method of methods) console.log(`  ${method.id}: ${method.name} ${method.decoupled ? "(decoupled, pushTAN)" : ""}`);

  const decoupled = methods.filter((method) => method.decoupled);

  if (decoupled.length === 0) throw new Error("Die Bank bietet kein decoupled TAN Verfahren an.");

  const wanted = decoupled.length === 1 ? String(decoupled[0].id) : await ask(`Welche TAN Methode? (${decoupled.map((method) => method.id).join(", ")}): `);
  const method = decoupled.find((candidate) => String(candidate.id) === wanted);

  if (!method) throw new Error("Unbekannte TAN Methode");

  fints.selectTanMethod(method.id);

  console.log("\n3. Zweite Synchronisation mit pushTAN (Konten)");
  const accounts = await untilApproved(await fints.synchronize(), (reference) => fints.synchronizeWithTan(reference));

  console.log("\n4. Unterstützte Abrufe");
  for (const entry of fints.support()) console.log(`  ${entry.transId}: ${entry.versions.length > 0 ? `Versionen ${entry.versions.join(", ")}` : "nicht angeboten"}`);

  console.log("\n5. Konten");
  for (const account of accounts) console.log(`  ${account.name} | ${account.type} | ${account.currency} | ${maskIban(account.iban) ?? "ohne IBAN"}`);

  const account: FintsAccount | undefined = accounts.find((candidate) => candidate.type === "CheckingAccount") ?? accounts[0];

  if (!account) throw new Error("Kein Konto gefunden");

  console.log(`\n6. Saldo von "${account.name}"`);
  const balance = await untilApproved(await fints.getBalance(account.externalId), (reference) => fints.getBalanceWithTan(reference));
  console.log(balance ? `  Saldo vorhanden (${balance.currency}), Stand ${balance.date.toISOString().slice(0, 10)}` : "  Die Bank hat keinen Saldo geliefert");

  console.log(`\n7. Umsätze der letzten ${STATEMENT_DAYS} Tage`);
  const to = new Date();
  const from = new Date(to.getTime() - STATEMENT_DAYS * 24 * 60 * 60 * 1000);
  const bookings = await untilApproved(await fints.getBookings(account.externalId, from, to), (reference) => fints.getBookingsWithTan(reference));
  const first30 = bookings.length > 0 ? bookings.map((booking) => booking.bookingDate.getTime()).sort((a, b) => a - b)[0] : null;
  console.log(`  ${bookings.length} Buchungen${first30 ? `, älteste vom ${new Date(first30).toISOString().slice(0, 10)}` : ""}`);

  // The backend saves the banking information as JSON and opens the next session from it, so prove that works.
  console.log("\n8. Gespeicherte Bankdaten wieder verwenden (so arbeitet der spätere Abruf)");
  const saved = JSON.parse(JSON.stringify(fints.bankingInformation)) as typeof fints.bankingInformation;
  const again = await ReadonlyFints.open({ bankingInformation: saved, bankUrl, blz, loginName, pin, productId, productVersion, tanMethodId: method.id });
  const balanceAgain = await untilApproved(await again.getBalance(account.externalId), (reference) => again.getBalanceWithTan(reference));
  console.log(balanceAgain ? "  Der Abruf mit den gespeicherten Bankdaten hat geklappt" : "  Die Bank hat mit den gespeicherten Bankdaten keinen Saldo geliefert");

  console.log(`\nTAN Methode zum Speichern: ${method.id}. Fertig, es wurde nichts gespeichert.`);
}

main().catch((error: unknown) => {
  console.error(`\nFehler: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
