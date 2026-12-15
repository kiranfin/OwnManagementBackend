import { bucketSamples, SampleRow } from "./metrics-buckets";

const base = Date.UTC(2026, 11, 16, 12, 0, 0);

function sample(minutes: number, values: Partial<SampleRow> = {}): SampleRow {
  return { at: new Date(base + minutes * 60_000), cpu: null, memTotal: null, memUsed: null, netIn: null, netOut: null, ...values };
}

describe("bucketSamples", () => {
  it("keeps raw minutes for 1h", () => {
    const result = bucketSamples([sample(0, { cpu: 10 }), sample(1, { cpu: 20 })], "1h");

    expect(result.stepSeconds).toBe(60);
    expect(result.series.find((series) => series.key === "cpu")?.points).toEqual([
      [base, 10],
      [base + 60_000, 20]
    ]);
  });

  it("averages minutes into 15 minute buckets for 24h and turns memory into percent", () => {
    const result = bucketSamples(
      [sample(0, { cpu: 10, memTotal: 200, memUsed: 50 }), sample(5, { cpu: 30, memTotal: 200, memUsed: 150 }), sample(16, { cpu: 50 })],
      "24h"
    );

    expect(result.stepSeconds).toBe(900);
    expect(result.series.find((series) => series.key === "cpu")?.points).toEqual([
      [base, 20],
      [base + 900_000, 50]
    ]);
    expect(result.series.find((series) => series.key === "mem")?.points).toEqual([[base, 50]]);
  });

  it("buckets 7d by two hours and skips series without data", () => {
    const result = bucketSamples([sample(0, { netIn: 100 }), sample(100, { netIn: 300 })], "7d");

    expect(result.stepSeconds).toBe(7200);
    expect(result.series.find((series) => series.key === "netIn")?.points).toEqual([[base, 200]]);
    expect(result.series.find((series) => series.key === "netOut")?.points).toEqual([]);
  });
});
