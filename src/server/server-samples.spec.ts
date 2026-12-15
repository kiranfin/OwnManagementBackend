import { MinuteAverage, netDelta, valuesOf } from "./server-samples";

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 16, 12, 0, seconds));
const empty = { cpu: null, diskTotal: null, diskUsed: null, load1: null, memTotal: null, memUsed: null, netIn: null, netOut: null };

describe("netDelta", () => {
  it("is empty for the first report", () => {
    expect(netDelta(null, { at: 1000, rxBytes: 5, txBytes: 5 })).toBeNull();
  });

  it("gives the bytes and seconds between two reports", () => {
    expect(netDelta({ at: 0, rxBytes: 1000, txBytes: 200 }, { at: 15_000, rxBytes: 4000, txBytes: 500 })).toEqual({
      inBytes: 3000,
      outBytes: 300,
      seconds: 15
    });
  });

  it("treats a counter that went backwards as a reboot", () => {
    expect(netDelta({ at: 0, rxBytes: 9000, txBytes: 9000 }, { at: 15_000, rxBytes: 100, txBytes: 100 })).toBeNull();
  });
});

describe("valuesOf", () => {
  it("turns free and available bytes into used bytes and counters into rates", () => {
    const values = valuesOf(
      { cpu: 12.5, disk: { freeBytes: 40, totalBytes: 100 }, load: 0.3, memory: { availableBytes: 25, totalBytes: 100 } },
      { inBytes: 3000, outBytes: 300, seconds: 15 }
    );

    expect(values).toEqual({ cpu: 12.5, diskTotal: 100, diskUsed: 60, load1: 0.3, memTotal: 100, memUsed: 75, netIn: 200, netOut: 20 });
  });

  it("keeps missing readings null", () => {
    expect(valuesOf({}, null)).toEqual(empty);
  });
});

describe("MinuteAverage", () => {
  it("averages the reports of one minute and starts over in the next", () => {
    const average = new MinuteAverage();

    average.add(at(5), { ...empty, cpu: 10 });
    const second = average.add(at(20), { ...empty, cpu: 30, netIn: 100 });

    expect(second.minute).toEqual(at(0));
    expect(second.mean.cpu).toBe(20);
    expect(second.mean.netIn).toBe(100);
    expect(second.mean.memUsed).toBeNull();

    const next = average.add(at(65), { ...empty, cpu: 50 });
    expect(next.minute).toEqual(at(60));
    expect(next.mean.cpu).toBe(50);
    expect(next.mean.netIn).toBeNull();
  });
});
