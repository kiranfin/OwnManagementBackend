import { toBasisPoints, toCents } from "../money";

/** What the rest of the module needs from the CLI, in cents and plain types. Unknown values are `null`, never zero. */
export type ScPortfolio = { id: string; name: string };
export type ScHolding = { costCents: number | null; dayChangeBp: number | null; isin: string; name: string; quantity: string; valueCents: number | null };
export type ScSavingsPlan = { amountCents: number; interval: string; isin: string; name: string; nextDate: Date | null };
export type ScTransaction = { amountCents: number; bookingDate: Date; counterparty: string | null; externalId: string | null; kind: string | null; pending: boolean };
export type ScChartPoint = { at: Date; valueCents: number };

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

/** The CLI wraps its answer in `{ ok, data }`. The mappers also accept the bare payload, so a changed envelope does not break them. */
function payload(json: unknown): Json {
  if (!isObject(json)) return {};

  return isObject(json.data) ? json.data : json;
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

export function mapHoldings(json: unknown): ScHolding[] {
  const data = payload(json);

  return [...list(data, "items"), ...list(data, "crypto_items")].flatMap((item) => {
    const isin = text(first(item, "isin"));

    if (!isin) return [];

    return [
      {
        costCents: toCents(first(item, "cost_basis", "costBasis", "invested", "buy_in_value")),
        dayChangeBp: toBasisPoints(first(item, "day_change_percent", "dayChangePercent"), "percent"),
        isin,
        name: text(first(item, "name", "security_name", "instrument_name")) ?? isin,
        quantity: quantityText(first(item, "quantity", "shares", "size")),
        valueCents: toCents(first(item, "value", "market_value", "marketValue", "current_value"))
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

/** One page of broker transactions and the cursor of the next one. Items without a date or amount are skipped. */
export function mapTransactions(json: unknown): { cursor: string | null; items: ScTransaction[] } {
  const data = payload(json);
  const items = list(data, "items").flatMap((item) => {
    const bookingDate = dateOf(first(item, "date", "booked_at", "timestamp", "created_at"));
    const amountCents = toCents(first(item, "amount", "value"));

    if (!bookingDate || amountCents === null) return [];

    const status = text(first(item, "status"))?.toLowerCase();

    return [
      {
        amountCents,
        bookingDate,
        counterparty: text(first(item, "name", "description", "security_name")),
        externalId: text(first(item, "id", "transaction_id")),
        kind: text(first(item, "type", "kind")),
        pending: status === "pending" || status === "open"
      }
    ];
  });

  return { cursor: text(data.cursor), items };
}

export function mapChart(json: unknown): ScChartPoint[] {
  return list(payload(json), "points", "data_points", "series").flatMap((point) => {
    const at = dateOf(first(point, "timestamp", "date", "time"));
    const valueCents = toCents(first(point, "value", "valuation"));

    return at && valueCents !== null ? [{ at, valueCents }] : [];
  });
}
