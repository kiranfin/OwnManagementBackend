import { readFile, statfs } from "node:fs/promises";
import { cpus, freemem, hostname, loadavg, platform, release, totalmem, type, uptime } from "node:os";
import { HostInfo, Stats } from "./types";

type CpuTimes = { idle: number; total: number };

/** Interfaces that only carry traffic between this machine's own containers: counting them would double the traffic. */
export const VIRTUAL_INTERFACES = /^(lo|docker\d*|veth.*|br-.*|virbr.*)$/;

const isLinux = () => platform() === "linux";

/** Sum over the real network interfaces, from the text of /proc/net/dev. */
export function parseNetDev(text: string): { rxBytes: number; txBytes: number } | null {
  let rxBytes = 0;
  let txBytes = 0;
  let found = false;

  for (const line of text.split("\n").slice(2)) {
    const [name, counters] = line.split(":");
    if (!counters || VIRTUAL_INTERFACES.test(name.trim())) continue;

    const fields = counters.trim().split(/\s+/).map(Number);
    if (fields.length < 9 || fields.some(Number.isNaN)) continue;

    rxBytes += fields[0];
    txBytes += fields[8];
    found = true;
  }

  return found ? { rxBytes, txBytes } : null;
}

/** MemAvailable is what `free` shows as available, freemem() would count the page cache as used. */
export function parseMeminfo(text: string): { totalBytes: number; availableBytes: number } | null {
  const value = (key: string) => {
    const match = new RegExp(`^${key}:\\s+(\\d+) kB`, "m").exec(text);
    return match ? Number(match[1]) * 1024 : null;
  };
  const totalBytes = value("MemTotal");
  const availableBytes = value("MemAvailable");

  return totalBytes !== null && availableBytes !== null ? { availableBytes, totalBytes } : null;
}

/** The nice name of the distribution from the text of /etc/os-release. */
export function parsePrettyName(text: string): string | null {
  const match = /^PRETTY_NAME=(.*)$/m.exec(text);
  return match ? match[1].trim().replace(/^"(.*)"$/, "$1") : null;
}

/** Sum over all cores, like the first line of /proc/stat. */
function readCpuTimes(): CpuTimes {
  return cpus().reduce(
    (sum, cpu) => {
      const { idle, irq, nice, sys, user } = cpu.times;
      return { idle: sum.idle + idle, total: sum.total + idle + irq + nice + sys + user };
    },
    { idle: 0, total: 0 }
  );
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}

async function readDisk(): Promise<{ totalBytes: number; freeBytes: number } | null> {
  try {
    const stats = await statfs(isLinux() ? "/" : process.cwd());
    return { freeBytes: stats.bavail * stats.bsize, totalBytes: stats.blocks * stats.bsize };
  } catch {
    return null;
  }
}

/** Reads the machine's values. Whatever a platform cannot give stays null, so the agent also starts on Windows. */
export class StatsReader {
  private last: CpuTimes | null = readCpuTimes();

  /** CPU is the share of busy time since the previous call, so the first reading after start has none. */
  async read(): Promise<Stats> {
    const current = readCpuTimes();
    const previous = this.last;
    this.last = current;

    const total = previous ? current.total - previous.total : 0;
    const idle = previous ? current.idle - previous.idle : 0;
    const meminfo = isLinux() ? await readText("/proc/meminfo") : null;
    const netDev = isLinux() ? await readText("/proc/net/dev") : null;

    return {
      cpu: total > 0 ? Math.round(((total - idle) / total) * 1000) / 10 : null,
      disk: await readDisk(),
      load: isLinux() ? loadavg()[0] : null,
      memory: (meminfo ? parseMeminfo(meminfo) : null) ?? { availableBytes: freemem(), totalBytes: totalmem() },
      net: netDev ? parseNetDev(netDev) : null
    };
  }
}

export async function readHostInfo(): Promise<HostInfo> {
  const osRelease = isLinux() ? await readText("/etc/os-release") : null;
  const disk = await readDisk();

  return {
    bootedAt: new Date(Date.now() - uptime() * 1000).toISOString(),
    cpuCount: cpus().length,
    diskTotal: disk?.totalBytes ?? null,
    hostname: hostname(),
    kernel: release(),
    memTotal: totalmem(),
    os: (osRelease ? parsePrettyName(osRelease) : null) ?? `${type()} ${release()}`
  };
}
