import { MetricRange, MetricSeries, ServerMetrics } from "./server.types";

const HOUR_S = 60 * 60;

/** Window and bucket size per range: raw minutes for 1 h, 15 minutes for 24 h, 2 hours for 7 d. */
export const RANGES: Record<MetricRange, { windowSeconds: number; stepSeconds: number }> = {
  "1h": { stepSeconds: 60, windowSeconds: HOUR_S },
  "24h": { stepSeconds: 15 * 60, windowSeconds: 24 * HOUR_S },
  "7d": { stepSeconds: 2 * HOUR_S, windowSeconds: 7 * 24 * HOUR_S }
};

export type SampleRow = {
  at: Date;
  cpu: number | null;
  memUsed: number | null;
  memTotal: number | null;
  netIn: number | null;
  netOut: number | null;
};

/** Averages the minute samples into buckets of the range's step. A bucket without values leaves a gap. */
export function bucketSamples(rows: SampleRow[], range: MetricRange): ServerMetrics {
  const { stepSeconds } = RANGES[range];
  const stepMs = stepSeconds * 1000;
  const sums = new Map<MetricSeries["key"], Map<number, { sum: number; count: number }>>();

  const add = (key: MetricSeries["key"], bucket: number, value: number | null) => {
    if (value === null) return;
    const byBucket = sums.get(key) ?? new Map<number, { sum: number; count: number }>();
    const entry = byBucket.get(bucket) ?? { count: 0, sum: 0 };
    entry.sum += value;
    entry.count += 1;
    byBucket.set(bucket, entry);
    sums.set(key, byBucket);
  };

  for (const row of rows) {
    const bucket = Math.floor(row.at.getTime() / stepMs) * stepMs;
    add("cpu", bucket, row.cpu);
    add("mem", bucket, row.memUsed !== null && row.memTotal ? (row.memUsed / row.memTotal) * 100 : null);
    add("netIn", bucket, row.netIn);
    add("netOut", bucket, row.netOut);
  }

  const keys: MetricSeries["key"][] = ["cpu", "mem", "netIn", "netOut"];
  const series = keys.map((key) => ({
    key,
    points: [...(sums.get(key) ?? [])]
      .sort(([a], [b]) => a - b)
      .map(([bucket, { count, sum }]): [number, number] => [bucket, Math.round((sum / count) * 100) / 100])
  }));

  return { range, series, stepSeconds };
}
