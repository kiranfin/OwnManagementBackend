import cash from "./fixtures/cash-breakdown.json";
import chart from "./fixtures/chart.json";
import holdings from "./fixtures/holdings.json";
import portfolios from "./fixtures/portfolios.json";
import savingsPlans from "./fixtures/savings-plans.json";
import transactions from "./fixtures/transactions.json";
import { mapCashBalanceCents, mapChart, mapHoldings, mapPortfolios, mapSavingsPlans, mapTransactions } from "./scalable-mapper";

// The fixtures are written from the field names of the CLI documentation. Replace them with a recorded
// `sc ... --json` answer after the first real login, the mappers only read the fields named here.
describe("scalable mapper", () => {
  it("maps the portfolios", () => {
    expect(mapPortfolios(portfolios)).toEqual([
      { id: "pf_8c1d2e", name: "Hauptdepot" },
      { id: "pf_77aa01", name: "Kinderdepot" }
    ]);
  });

  it("reads the cash balance in cents and keeps a missing one unknown", () => {
    expect(mapCashBalanceCents(cash)).toBe(31240);
    expect(mapCashBalanceCents({ data: { cash_balance: null } })).toBeNull();
  });

  it("maps holdings with unknown values as null and includes crypto", () => {
    const rows = mapHoldings(holdings);

    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({ costCents: 780000, dayChangeBp: 60, isin: "IE00B4L5Y983", name: "iShares Core MSCI World", quantity: "112.5", valueCents: 912075 });
    expect(rows[1].costCents).toBeNull();
    expect(rows[1].dayChangeBp).toBeNull();
    expect(rows[2].isin).toBe("GB00BJYS1G50");
  });

  it("maps savings plans", () => {
    const plans = mapSavingsPlans(savingsPlans);

    expect(plans).toHaveLength(2);
    expect(plans[0]).toMatchObject({ amountCents: 15000, interval: "monthly", isin: "IE00B4L5Y983" });
    expect(plans[0].nextDate?.toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(plans[1].nextDate).toBeNull();
  });

  it("maps a transaction page with its cursor and the pending flag", () => {
    const page = mapTransactions(transactions);

    expect(page.cursor).toBe("c_next_page");
    expect(page.items.map((item) => item.amountCents)).toEqual([-15000, 50000, -25000]);
    expect(page.items.map((item) => item.pending)).toEqual([false, false, true]);
    expect(page.items[0]).toMatchObject({ counterparty: "iShares Core MSCI World", externalId: "tx_1001", kind: "savings_plan" });
  });

  it("maps the chart points", () => {
    expect(mapChart(chart).map((point) => point.valueCents)).toEqual([1410000, 1450050, 1490255]);
  });

  it("survives garbage without throwing", () => {
    expect(mapHoldings(null)).toEqual([]);
    expect(mapTransactions("nope")).toEqual({ cursor: null, items: [] });
    expect(mapChart({ data: { points: [{ value: "x" }] } })).toEqual([]);
  });
});
