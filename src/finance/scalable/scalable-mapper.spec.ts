import cash from "./fixtures/cash-breakdown.json";
import chart from "./fixtures/chart.json";
import holdings from "./fixtures/holdings.json";
import portfolios from "./fixtures/portfolios.json";
import quote from "./fixtures/quote.json";
import savingsPlans from "./fixtures/savings-plans.json";
import transactions from "./fixtures/transactions.json";
import { mapCashBalanceCents, mapChart, mapChartReturn, mapHoldings, mapPortfolios, mapQuoteDayChangeBp, mapSavingsPlans, mapTransactions } from "./scalable-mapper";

// The fixtures have the shape of real `sc ... --json` answers (recorded with sc 1.4.0 after the first real login), with invented
// names, ids and amounts. The status of a pending order is the one thing not seen yet, SETTLED is the only recorded status.
describe("scalable mapper", () => {
  it("maps the portfolios", () => {
    expect(mapPortfolios(portfolios)).toEqual([{ id: "pfAAAAAAAAAAAAAAAAAAAA", name: "Depot" }]);
  });

  it("reads the cash balance in cents and keeps a missing one unknown", () => {
    expect(mapCashBalanceCents(cash)).toBe(31240);
    expect(mapCashBalanceCents({ data: { cash_balance: null } })).toBeNull();
  });

  // Regression: the answer lives in `data.result` and the value is `valuation`, so a real depot showed 0 euro.
  it("maps holdings from data.result, works out the cost from the unit price and skips crypto without an ISIN", () => {
    const rows = mapHoldings(holdings);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ costCents: 779963, dayChangeBp: null, isin: "IE0000000001", name: "Example World ETF", quantity: "112.5", valueCents: 912075 });
    expect(rows[1].costCents).toBeNull();
    expect(rows[1].valueCents).toBe(178180);
  });

  it("maps savings plans", () => {
    const plans = mapSavingsPlans(savingsPlans);

    expect(plans).toHaveLength(2);
    expect(plans[0]).toMatchObject({ amountCents: 15000, interval: "MONTHLY", isin: "IE0000000001" });
    expect(plans[0].nextDate?.toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(plans[1].nextDate).toBeNull();
  });

  it("maps a transaction page with its cursor and the pending flag", () => {
    const page = mapTransactions(transactions);

    expect(page.cursor).toBe("c_next_page");
    expect(page.items.map((item) => item.amountCents)).toEqual([-15000, 50000, 1787, -25000]);
    expect(page.items.map((item) => item.pending)).toEqual([false, false, false, true]);
    expect(page.items.map((item) => item.kind)).toEqual(["Sparplan", "Einzahlung", "Ausschüttung", "Kauf"]);
    expect(page.items[0]).toMatchObject({ counterparty: "Example World ETF", externalId: "tx_1001" });
    expect(page.items[0].bookingDate.toISOString()).toBe("2026-12-15T08:00:06.482Z");
    expect(page.items[1].counterparty).toBeNull();
  });

  it("maps the chart points", () => {
    expect(mapChart(chart).map((point) => point.valueCents)).toEqual([1410000, 1450050, 1490255]);
  });

  it("takes the return of a chart from the CLI, which already leaves out deposits", () => {
    expect(mapChartReturn(chart)).toEqual({ bp: 569, cents: 80200 });
    expect(mapChartReturn({ data: { result: { data_points: [{ absolute_return: 5, valuation: 100 }, { absolute_return: -10, valuation: 90 }] } } })).toEqual({ bp: -1000, cents: -1000 });
  });

  it("reads the change of today from the intraday performance of a quote", () => {
    expect(mapQuoteDayChangeBp(quote)).toBe(166);
    expect(mapQuoteDayChangeBp({ data: { result: { quote_performances: [{ performance: 0.1, timeframe: "ONE_WEEK" }] } } })).toBeNull();
  });

  it("survives garbage without throwing", () => {
    expect(mapHoldings(null)).toEqual([]);
    expect(mapTransactions("nope")).toEqual({ cursor: null, items: [] });
    expect(mapChart({ data: { points: [{ value: "x" }] } })).toEqual([]);
    expect(mapChartReturn("nope")).toBeNull();
    expect(mapChartReturn({ data: { result: { data_points: [{ absolute_return: 5 }] } } })).toBeNull();
    expect(mapQuoteDayChangeBp(null)).toBeNull();
  });
});
