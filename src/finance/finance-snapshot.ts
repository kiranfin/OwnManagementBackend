import { FinanceAccountKind } from "@prisma/client";
import { toWallTime } from "../common/zoned-time";

export const CHART_RANGES = ["1W", "1M", "6M", "1J"] as const;
export type ChartRange = (typeof CHART_RANGES)[number];

/** Calendar days each chart range reaches back. */
export const RANGE_DAYS: Record<ChartRange, number> = { "1J": 365, "1M": 30, "1W": 7, "6M": 182 };

export type SnapshotTotals = { cashCents: number; depotCents: number; giroCents: number; totalCents: number };
export type SnapshotPoint = { day: string; totalCents: number };

const pad = (value: number) => String(value).padStart(2, "0");

/** The calendar day "YYYY-MM-DD" of a moment on the clock of the app. The Docker image runs in UTC, so this is never `toISOString`. */
export function dayKey(date: Date, timeZone: string): string {
  const wall = toWallTime(date, timeZone);

  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`;
}

/** Steps a day key back by whole days without touching a time zone: day keys are plain calendar dates. */
export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);

  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}

/** Sums the shown accounts into the three buckets of a snapshot. Accounts with an unknown balance count as nothing. */
export function snapshotTotals(accounts: { balanceCents: number | null; kind: FinanceAccountKind }[]): SnapshotTotals {
  const totals = { cashCents: 0, depotCents: 0, giroCents: 0 };

  for (const account of accounts) {
    const cents = account.balanceCents ?? 0;

    if (account.kind === FinanceAccountKind.DEPOT) totals.depotCents += cents;
    else if (account.kind === FinanceAccountKind.CASH) totals.cashCents += cents;
    else totals.giroCents += cents;
  }

  return { ...totals, totalCents: totals.cashCents + totals.depotCents + totals.giroCents };
}

/** The snapshots of one range, oldest first. A range reaches back from today and may hold fewer points for a new connection. */
export function pointsForRange(rows: SnapshotPoint[], range: ChartRange, today: string): SnapshotPoint[] {
  const start = shiftDay(today, -RANGE_DAYS[range]);

  return rows.filter((row) => row.day >= start && row.day <= today).sort((a, b) => a.day.localeCompare(b.day));
}

/** Change over the points of a range. `null` while there is only one point, there is nothing to compare yet. */
export function deltaOf(points: SnapshotPoint[]): number | null {
  if (points.length < 2) return null;

  return points[points.length - 1].totalCents - points[0].totalCents;
}

/** The change of `deltaOf` in basis points of the first point. `null` while there is only one point or the start was zero. */
export function deltaBpOf(points: SnapshotPoint[]): number | null {
  if (points.length < 2 || points[0].totalCents <= 0) return null;

  return Math.round(((points[points.length - 1].totalCents - points[0].totalCents) / points[0].totalCents) * 10_000);
}

/** Today's point is the live total, not the snapshot of the last sync, so the chart ends on the number shown above it. */
export function withLiveTotal(rows: SnapshotPoint[], today: string, totalCents: number): SnapshotPoint[] {
  return [...rows.filter((row) => row.day !== today), { day: today, totalCents }];
}
