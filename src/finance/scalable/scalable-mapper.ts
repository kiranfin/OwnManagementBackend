import { toBasisPoints, toCents } from "../money";

/** What the rest of the module needs from the CLI, in cents and plain types. Unknown values are `null`, never zero. */
export type ScPortfolio = { id: string; name: string };
export type ScHolding = { costCents: number | null; dayChangeBp: number | null; isin: string; name: string; quantity: string; valueCents: number | null };
export type ScSavingsPlan = { amountCents: number; interval: string; isin: string; name: string; nextDate: Date | null };
export type ScTransaction = { amountCents: number; bookingDate: Date; counterparty: string | null; externalId: string | null; kind: string | null; pending: boolean };
export type ScChartPoint = { at: Date; valueCents: number };
/** A change in cents and basis points of the value it started from. */
export type ScChange = { bp: number; cents: number };

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The CLI wraps its answer in `{ ok, data }`, and most commands put the content one level deeper in `data.result` (the portfolio
 * list is directly in `data`). The mappers also accept the bare payload, so a changed envelope does not break them.
 */
function payload(json: unknown): Json {
  if (!isObject(json)) return {};

  const data = isObject(json.data) ? json.data : json;

  return isObject(data.result) ? data.result : data;
}

function first(source: Json, ...keys: string[]): unknown {
  for (const key of keys) if (source[key] !== undefined && source[key] !== null) return source[key];

  return null;
}

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

/** Quantities come as numbers or as strings, never as objects. Anything else counts as 0. */
function quantityText(value: unknown): string {
  return typeof value === "number" || typeof value === "string" ? String(value) : "0";
}

function list(source: Json, ...keys: string[]): Json[] {
  const found = first(source, ...keys);

  return Array.isArray(found) ? found.filter(isObject) : [];
}

function dateOf(value: unknown): Date | null {
  const raw = text(value);
  const date = raw ? new Date(raw) : null;

  return date && !Number.isNaN(date.getTime()) ? date : null;
}

export function mapPortfolios(json: unknown): ScPortfolio[] {
  const data = payload(json);

  return list(data, "portfolios", "items").flatMap((item) => {
    const id = text(first(item, "id", "portfolio_id", "portfolioId"));

    return id ? [{ id, name: text(first(item, "name", "display_name", "label")) ?? "Depot" }] : [];
  });
}

/** `null` when the broker does not report a cash balance. */
export function mapCashBalanceCents(json: unknown): number | null {
  return toCents(first(payload(json), "cash_balance", "cashBalance"));
}

/** The CLI reports the average buy price per unit (`fifo_price`), not the invested sum. */
function costCentsOf(item: Json, quantity: string): number | null {
  const stated = toCents(first(item, "cost_basis", "costBasis", "invested", "buy_in_value"));
  const unitPrice = first(item, "fifo_price");
  const units = Number(quantity);

  if (stated !== null) return stated;

  return typeof unitPrice === "number" && Number.isFinite(units) ? toCents(unitPrice * units) : null;
}

export function mapHoldings(json: unknown): ScHolding[] {
  const data = payload(json);

  return [...list(data, "items"), ...list(data, "crypto_items")].flatMap((item) => {
    const isin = text(first(item, "isin"));

    if (!isin) return [];

    const quantity = quantityText(first(item, "quantity", "shares", "size"));

    return [
      {
        costCents: costCentsOf(item, quantity),
        dayChangeBp: toBasisPoints(first(item, "day_change_percent", "dayChangePercent"), "percent"),
        isin,
        name: text(first(item, "name", "security_name", "instrument_name")) ?? isin,
        quantity,
        valueCents: toCents(first(item, "valuation", "value", "market_value", "marketValue", "current_value"))
      }
    ];
  });
}

export function mapSavingsPlans(json: unknown): ScSavingsPlan[] {
  return list(payload(json), "items", "savings_plans", "savingsPlans").flatMap((item) => {
    const isin = text(first(item, "isin"));
    const amountCents = toCents(first(item, "amount", "rate"));

    if (!isin || amountCents === null) return [];

    return [
      {
        amountCents,
        interval: text(first(item, "interval", "frequency")) ?? "monthly",
        isin,
        name: text(first(item, "name", "security_name")) ?? isin,
        nextDate: dateOf(first(item, "next_execution_date", "nextExecutionDate", "next_date"))
      }
    ];
  });
}

const SECURITY_KINDS: Record<string, string> = { BUY: "Kauf", SELL: "Verkauf" };
const CASH_KINDS: Record<string, string> = { DEPOSIT: "Einzahlung", DISTRIBUTION: "Ausschüttung" };

/** German label of a booking. A savings plan execution is a BUY with the security type SAVINGS_PLAN. Unknown types stay neutral. */
function kindOf(item: Json): string {
  const cash = text(first(item, "cash_transaction_type"));

  if (cash) return CASH_KINDS[cash] ?? "Umsatz";

  if (text(first(item, "security_transaction_type")) === "SAVINGS_PLAN") return "Sparplan";

  return SECURITY_KINDS[text(first(item, "side")) ?? ""] ?? "Umsatz";
}

/** One page of broker transactions and the cursor of the next one. Items without a date or amount are skipped. */
export function mapTransactions(json: unknown): { cursor: string | null; items: ScTransaction[] } {
  const data = payload(json);
  const items = list(data, "items").flatMap((item) => {
    const bookingDate = dateOf(first(item, "last_event_datetime", "date", "booked_at", "timestamp", "created_at"));
    const amountCents = toCents(first(item, "amount", "value"));

    if (!bookingDate || amountCents === null) return [];

    const status = text(first(item, "status"))?.toLowerCase();

    return [
      {
        amountCents,
        bookingDate,
        counterparty: text(first(item, "name", "description", "security_name")),
        externalId: text(first(item, "id", "transaction_id")),
        kind: kindOf(item),
        pending: status === "pending" || status === "open"
      }
    ];
  });

  return { cursor: text(data.cursor), items };
}

export function mapChart(json: unknown): ScChartPoint[] {
  return list(payload(json), "points", "data_points", "series").flatMap((point) => {
    const at = dateOf(first(point, "timestamp_utc", "timestamp", "date", "time"));
    const valueCents = toCents(first(point, "value", "valuation"));

    return at && valueCents !== null ? [{ at, valueCents }] : [];
  });
}

/**
 * What the portfolio earned over a chart's timeframe. The CLI's `absolute_return` already leaves out deposits and
 * withdrawals (a month with a 350 EUR savings plan shows the gain, not the 350 EUR), so it is the real return and not
 * the difference of the two end values. The percentage is taken from the value the timeframe started at.
 */
export function mapChartReturn(json: unknown): ScChange | null {
  const data = payload(json);
  const points = list(data, "points", "data_points", "series");
  const reference = isObject(data.closing_reference_point) ? data.closing_reference_point : points[0];
  const cents = points.length > 0 ? toCents(first(points[points.length - 1], "absolute_return")) : null;
  const base = reference ? toCents(first(reference, "valuation", "value")) : null;

  if (cents === null || base === null || base <= 0) return null;

  return { bp: Math.round((cents / base) * 10_000), cents };
}

/** Change of a security since the last close, from the intraday performance of its quote. `null` when the CLI gives none. */
export function mapQuoteDayChangeBp(json: unknown): number | null {
  const intraday = list(payload(json), "quote_performances").find((entry) => first(entry, "timeframe") === "INTRADAY");

  return intraday ? toBasisPoints(first(intraday, "performance"), "ratio") : null;
}
