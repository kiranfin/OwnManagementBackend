import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { basename } from "node:path";
import { PrismaService } from "../prisma/prisma.service";
import { listContainers } from "./docker-client";
import { findProcessesForInodes, listListeningSockets, localPort } from "./proc-net";
import { DiscoveredService } from "./server.types";

const CACHE_TTL_MS = 2 * 60 * 1000;
const PROBE_TIMEOUT_MS = 1500;
const MAX_PORTS = 40;
/** Tried in this order, the first 2xx wins. */
const HEALTH_PATHS = ["/api/health", "/health", "/healthz", "/status", "/"];
/** Never HTTP backends worth monitoring: ssh, mail, dns, web server, databases, caches. */
const SKIP_PORTS = new Set([22, 25, 53, 80, 443, 3306, 5432, 5433, 6379, 11211, 27017]);

type Probe = { isHttp: boolean; healthPath: string | null; statusCode: number | null };

/**
 * Finds HTTP services on this machine that are not monitored yet.
 * Source one (always): listening ports from /proc, mapped to their process. Works without Docker.
 * Source two (when available): running Docker containers with published ports. Labels
 * `ownmanagement.name` and `ownmanagement.health` set the name and the health path.
 */
@Injectable()
export class DiscoveryService {
  private cache: { expiresAt: number; knownKey: string; value: Promise<DiscoveredService[]> } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService
  ) {}

  invalidate() {
    this.cache = null;
  }

  discover(knownUrls: string[]): Promise<DiscoveredService[]> {
    const knownKey = [...knownUrls].sort().join("|");
    const now = Date.now();

    if (this.cache && this.cache.expiresAt > now && this.cache.knownKey === knownKey) {
      return this.cache.value;
    }

    const value = this.scan(knownUrls).catch((error: unknown) => {
      this.cache = null;
      throw error;
    });

    this.cache = { expiresAt: now + CACHE_TTL_MS, knownKey, value };
    return value;
  }

  async dismiss(key: string) {
    await this.prisma.dismissedDiscovery.upsert({ create: { key }, update: {}, where: { key } });
    this.invalidate();
  }

  private async scan(knownUrls: string[]): Promise<DiscoveredService[]> {
    const ownPort = this.config.get<number>("PORT", 3000);
    const knownPorts = new Set([ownPort, ...knownUrls.map(localPort).filter((port): port is number => port !== null)]);
    const dismissed = new Set((await this.prisma.dismissedDiscovery.findMany({ select: { key: true } })).map((row) => row.key));

    const [fromDocker, fromProcesses] = await Promise.all([this.scanDocker(knownPorts), this.scanProcesses(knownPorts)]);
    const dockerPorts = new Set(fromDocker.map((service) => service.port));

    // A published container port also shows up as a listening docker-proxy process, the container entry wins.
    return [...fromDocker, ...fromProcesses.filter((service) => !dockerPorts.has(service.port))]
      .filter((service) => !dismissed.has(service.key))
      .sort((a, b) => a.port - b.port);
  }

  private async scanProcesses(knownPorts: Set<number>): Promise<DiscoveredService[]> {
    const sockets = (await listListeningSockets())
      .filter((socket) => !knownPorts.has(socket.port) && !SKIP_PORTS.has(socket.port))
      .slice(0, MAX_PORTS);
    const processes = await findProcessesForInodes(sockets.map((socket) => socket.inode));

    const results = await Promise.all(
      sockets.map(async (socket): Promise<DiscoveredService | null> => {
        const probe = await probePort(socket.port);
        if (!probe.isHttp) return null;

        const process = processes.get(socket.inode);
        const name =
          process?.packageName?.replace(/^@[^/]+\//, "") ??
          (process?.directory && process.directory !== "/" ? basename(process.directory) : null) ??
          `Dienst auf Port ${socket.port}`;

        return {
          command: process?.command ?? null,
          directory: process?.directory ?? null,
          healthPath: probe.healthPath,
          key: `port:${socket.port}`,
          name,
          port: socket.port,
          statusCode: probe.statusCode,
          suggestedUrl: `http://127.0.0.1:${socket.port}${probe.healthPath ?? "/"}`,
          via: "process"
        };
      })
    );

    return results.filter((service): service is DiscoveredService => service !== null);
  }

  private async scanDocker(knownPorts: Set<number>): Promise<DiscoveredService[]> {
    const containers = await listContainers(this.config.get<string>("DOCKER_HOST"));
    if (!containers) return [];

    const results: DiscoveredService[] = [];

    for (const container of containers) {
      if (container.State !== "running") continue;

      const port = container.Ports.find((entry) => entry.Type === "tcp" && entry.PublicPort)?.PublicPort;
      if (!port || knownPorts.has(port) || SKIP_PORTS.has(port)) continue;

      const containerName = (container.Names[0] ?? container.Id.slice(0, 12)).replace(/^\//, "");
      const labelPath = container.Labels?.["ownmanagement.health"];
      const probe = labelPath ? await probePath(port, labelPath) : await probePort(port);
      if (!labelPath && !probe.isHttp) continue;

      const healthPath = labelPath ?? probe.healthPath;

      results.push({
        command: container.Image,
        directory: null,
        healthPath,
        key: `docker:${containerName}`,
        name: container.Labels?.["ownmanagement.name"] ?? containerName,
        port,
        statusCode: probe.statusCode,
        suggestedUrl: `http://127.0.0.1:${port}${healthPath ?? "/"}`,
        via: "docker"
      });
    }

    return results;
  }
}

async function probePort(port: number): Promise<Probe> {
  let isHttp = false;
  let firstStatus: number | null = null;

  for (const path of HEALTH_PATHS) {
    const result = await probePath(port, path);

    if (result.statusCode === null) {
      // Not HTTP at all (or nothing answering), no point in trying more paths.
      if (!isHttp) return { healthPath: null, isHttp: false, statusCode: null };
      continue;
    }

    isHttp = true;
    firstStatus ??= result.statusCode;
    if (result.healthPath) return result;
  }

  return { healthPath: null, isHttp, statusCode: firstStatus };
}

async function probePath(port: number, path: string): Promise<Probe> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    });
    await response.body?.cancel();
    const ok = response.status >= 200 && response.status < 300;

    return { healthPath: ok ? path : null, isHttp: true, statusCode: response.status };
  } catch {
    return { healthPath: null, isHttp: false, statusCode: null };
  }
}
