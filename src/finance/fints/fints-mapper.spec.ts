import raw from "./fixtures/bookings.json";
import { accountKindOf, bookingHash, mapBookings } from "./fints-mapper";
import { FintsBooking } from "./readonly-fints";

const bookings: FintsBooking[] = raw.map((entry) => ({ ...entry, bookingDate: new Date(entry.bookingDate), valueDate: new Date(entry.valueDate) }));

describe("mapBookings", () => {
  const rows = mapBookings(bookings);

  it("turns amounts into cents and cleans the text", () => {
    expect(rows[0]).toMatchObject({ amountCents: -2384, counterparty: "REWE Markt Vaihingen", kind: "Kartenzahlung", purpose: "Kartenzahlung girocard 18.12. 17:42 Terminal 4711" });
    expect(rows[3].amountCents).toBe(112000);
    expect(rows[4]).toMatchObject({ counterparty: null, purpose: null });
  });

  it("gives two identical bookings of one day two different hashes", () => {
    expect(rows[1].hash).not.toBe(rows[2].hash);
    expect(new Set(rows.map((row) => row.hash)).size).toBe(rows.length);
  });

  it("gives the same hash on the next import, so nothing is stored twice", () => {
    expect(mapBookings(bookings).map((row) => row.hash)).toEqual(rows.map((row) => row.hash));
  });

  it("changes the hash when the amount changes", () => {
    const day = new Date("2026-12-18");

    expect(bookingHash(day, -100, "A", "B", 0)).not.toBe(bookingHash(day, -101, "A", "B", 0));
  });
});

describe("accountKindOf", () => {
  it("maps the kinds the module shows and drops the rest", () => {
    expect(accountKindOf("CheckingAccount")).toBe("GIRO");
    expect(accountKindOf("SavingsAccount")).toBe("SAVINGS");
    expect(accountKindOf("CreditCardAccount")).toBe("CARD");
    expect(accountKindOf("SecuritiesAccount")).toBeNull();
    expect(accountKindOf("LoanMortgageAccount")).toBeNull();
  });
});
