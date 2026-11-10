import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { readFile, statfs } from "node:fs/promises";
import { cpus, freemem, hostname, loadavg, platform, totalmem, uptime } from "node:os";
import { SystemStats } from "./server.types";

const CPU_SAMPLE_MS = 15 * 1000;

type CpuTimes = { idle: number; total: number };

/**
 * RAM, disk, load and CPU of the machine this backend runs on. On the Hetzner server that is the server itself,
 * so these fill the gaps of the Hetzner API (it has no RAM or disk usage).
 */
@Injectable()
export class SystemStatsService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private lastTimes: CpuTimes | null = null;
  private cpuPercent: number | null = null;

  onModuleInit() {
    this.lastTimes = readCpuTimes();
    this.timer = setInterval(() => this.sampleCpu(), CPU_SAMPLE_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async getStats(): Promise<SystemStats> {
    const isLinux = platform() === "linux";
    const diskPath = isLinux ? "/" : process.cwd();

    return {
      cpuCount: cpus().length,
      cpuPercent: this.cpuPercent,
      disk: await readDisk(diskPath),
      hostname: hostname(),
      load: isLinux ? (loadavg() as [number, number, number]) : null,
      memory: isLinux ? await readMeminfo() : { availableBytes: freemem(), totalBytes: totalmem() },
      platform: platform(),
      uptimeSeconds: Math.round(uptime())
    };
  }

  private sampleCpu() {
    const current = readCpuTimes();
    const last = this.lastTimes;
    this.lastTimes = current;

    if (!last) return;

    const total = current.total - last.total;
    const idle = current.idle - last.idle;
    this.cpuPercent = total > 0 ? Math.round(((total - idle) / total) * 1000) / 10 : null;
  }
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

/** MemAvailable is what free shows as "available", freemem() would count the page cache as used. */
async function readMeminfo() {
  try {
    const text = await readFile("/proc/meminfo", "utf8");
    const value = (key: string) => {
      const match = new RegExp(`^${key}:\\s+(\\d+) kB`, "m").exec(text);
      return match ? Number(match[1]) * 1024 : null;
    };
    const totalBytes = value("MemTotal");
    const availableBytes = value("MemAvailable");

    return totalBytes !== null && availableBytes !== null ? { availableBytes, totalBytes } : null;
  } catch {
    return null;
  }
}

async function readDisk(path: string) {
  try {
    const stats = await statfs(path);
    return { freeBytes: stats.bavail * stats.bsize, path, totalBytes: stats.blocks * stats.bsize };
  } catch {
    return null;
  }
}
