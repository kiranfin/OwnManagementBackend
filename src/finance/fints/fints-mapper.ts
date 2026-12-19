import { createHash } from "node:crypto";
import { FinanceAccountKind } from "@prisma/client";
import { FintsBooking } from "./readonly-fints";

/** A booking as the database stores it. `hash` is unique per account and drops a booking that was imported before. */
export type NewTransaction = {
  amountCents: number;
  bookingDate: Date;
  counterparty: string | null;
  hash: string;
  kind: string | null;
  pending: false;
  purpose: string | null;
  valueDate: Date | null;
};

const clean = (value: string | null): string | null => {
  const collapsed = value?.replace(/\s+/g, " ").trim();

  return collapsed ? collapsed : null;
};

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** Hash of date, amount, counterparty and purpose. `occurrence` tells apart two identical bookings of one day (two coffees). */
export function bookingHash(bookingDate: Date, amountCents: number, counterparty: string | null, purpose: string | null, occurrence: number): string {
  return createHash("sha256").update([dayOf(bookingDate), amountCents, counterparty ?? "", purpose ?? "", occurrence].join("|")).digest("hex");
}

/** Turns what the bank sent into rows. The bank answer is the same CAMT or MT940 data, the library already parsed either. */
export function mapBookings(bookings: FintsBooking[]): NewTransaction[] {
  const seen = new Map<string, number>();

  return bookings.map((booking) => {
    const amountCents = Math.round(booking.amount * 100);
    const counterparty = clean(booking.remoteName);
    const purpose = clean(booking.purpose);
    const key = [dayOf(booking.bookingDate), amountCents, counterparty, purpose].join("|");
    const occurrence = seen.get(key) ?? 0;

    seen.set(key, occurrence + 1);

    return {
      amountCents,
      bookingDate: booking.bookingDate,
      counterparty,
      hash: bookingHash(booking.bookingDate, amountCents, counterparty, purpose, occurrence),
      kind: clean(booking.bookingText),
      pending: false,
      purpose,
      valueDate: booking.valueDate
    };
  });
}

const KIND_BY_TYPE: Record<string, FinanceAccountKind> = {
  CheckingAccount: FinanceAccountKind.GIRO,
  CreditCardAccount: FinanceAccountKind.CARD,
  FixedDepositAccount: FinanceAccountKind.SAVINGS,
  SavingsAccount: FinanceAccountKind.SAVINGS
};

/** The kind of an account the bank listed, or `null` for types the module does not show (loans, insurances, securities). */
export function accountKindOf(type: string): FinanceAccountKind | null {
  return KIND_BY_TYPE[type] ?? null;
}
