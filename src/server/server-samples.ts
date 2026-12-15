import { StatsDto } from "./dto/agent.dto";
import { ServerLive } from "./server.types";

/** Network counters of the previous report, to turn the counters since boot into rates. */
export type NetCounters = { rxBytes: number; txBytes: number; at: number };

export type NetDelta = { inBytes: number; outBytes: number; seconds: number };

/**
 * Bytes since the previous report. null for the first report and after a reboot: the counters start from zero
 * then, so a negative step says nothing about the traffic of the interval.
 */
export function netDelta(previous: NetCounters | null, current: NetCounters): NetDelta | null {
  if (!previous) return null;

  const inBytes = current.rxBytes - previous.rxBytes;
  const outBytes = current.txBytes - previous.txBytes;
  const seconds = (current.at - previous.at) / 1000;

  return inBytes < 0 || outBytes < 0 || seconds <= 0 ? null : { inBytes, outBytes, seconds };
}

type Field = "cpu" | "memUsed" | "memTotal" | "diskUsed" | "diskTotal" | "netIn" | "netOut" | "load1";
type Values = Record<Field, number | null>;

/** The values of one report in the shape of a `ServerSample` row. */
export function valuesOf(stats: StatsDto, delta: NetDelta | null): Values {
  return {
    cpu: stats.cpu ?? null,
    diskTotal: stats.disk?.totalBytes ?? null,
    diskUsed: stats.disk ? stats.disk.totalBytes - stats.disk.freeBytes : null,
    load1: stats.load ?? null,
    memTotal: stats.memory?.totalBytes ?? null,
    memUsed: stats.memory ? stats.memory.totalBytes - stats.memory.availableBytes : null,
    netIn: delta ? delta.inBytes / delta.seconds : null,
    netOut: delta ? delta.outBytes / delta.seconds : null
  };
}

export function liveOf(values: Values, at: Date): ServerLive {
  return {
    at: at.toISOString(),
    cpu: values.cpu,
    diskTotal: values.diskTotal,
    diskUsed: values.diskUsed,
    load: values.load1,
    memTotal: values.memTotal,
    memUsed: values.memUsed,
    netIn: values.netIn,
    netOut: values.netOut
  };
}

/** Running average of the reports that fall into one minute, so a sample row is that minute's mean. */
export class MinuteAverage {
  private minute = 0;
  private count: Record<Field, number> = emptyCounts();
  private sum: Record<Field, number> = emptyCounts();

  /** Adds a report and returns the minute's start and the mean so far (a field nobody reported stays null). */
  add(at: Date, values: Values): { minute: Date; mean: Values } {
    const minute = Math.floor(at.getTime() / MINUTE_MS) * MINUTE_MS;

    if (minute !== this.minute) {
      this.minute = minute;
      this.count = emptyCounts();
      this.sum = emptyCounts();
    }

    const mean = {} as Values;
    for (const field of FIELDS) {
      const value = values[field];
      if (value !== null) {
        this.sum[field] += value;
        this.count[field] += 1;
      }
      mean[field] = this.count[field] ? this.sum[field] / this.count[field] : null;
    }

    return { mean, minute: new Date(minute) };
  }
}

const MINUTE_MS = 60 * 1000;
const FIELDS: Field[] = ["cpu", "memUsed", "memTotal", "diskUsed", "diskTotal", "netIn", "netOut", "load1"];

function emptyCounts(): Record<Field, number> {
  return { cpu: 0, diskTotal: 0, diskUsed: 0, load1: 0, memTotal: 0, memUsed: 0, netIn: 0, netOut: 0 };
}
