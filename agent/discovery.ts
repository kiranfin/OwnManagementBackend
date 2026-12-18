import { pingMinecraft } from "./check-minecraft";
import { listRunningContainers, RunningContainer } from "./discovery-containers";
import { PROBE_TIMEOUT_MS, Probe, probePath, probePort } from "./discovery-probe";
import { findProcessesForInodes, listListeningSockets, ListeningSocket, ProcessInfo } from "./proc-net";
import { pickServiceName } from "./service-name";
import { DiscoveredService } from "./types";

const MAX_PORTS = 40;
/** Never worth monitoring: ssh, mail, dns, web server, and the database of this project's own development setup. */
const SKIP_PORTS = new Set([22, 25, 53, 80, 443, 5433]);
/** Databases and caches do not speak HTTP, so they are offered as plain port checks and never probed. */
const DATABASE_NAMES = new Map([
  [3306, "MySQL"],
  [5432, "Postgres"],
  [6379, "Redis"],
  [11211, "Memcached"],
  [27017, "MongoDB"]
]);

/**
 * Finds what is worth monitoring on this machine. The backend leaves out what is monitored or dismissed already.
 * Source one (always): listening ports from /proc, mapped to their process. A port is a web address when it
 * answers HTTP, a Minecraft server when it answers a Server List Ping, a plain port check when it is a known database.
 * Source two: running containers (Docker API or Docker's own files), labels `ownmanagement.name` and
 * `ownmanagement.health` set the name and the health path. Containers whose ports are found anyway are left out.
 */
export async function scanServices(dockerHost: string | undefined): Promise<DiscoveredService[]> {
  const containers = await listRunningContainers(dockerHost);
  const [fromDocker, fromProcesses] = await Promise.all([scanDocker(containers), scanProcesses()]);
  const dockerPorts = new Set(fromDocker.map((service) => service.port));

  // A published container port also shows up as a listening docker-proxy process, the container entry wins.
  const found = [...fromDocker, ...fromProcesses.filter((service) => !dockerPorts.has(service.port))];
  const claimedPorts = new Set(found.map((service) => service.port));

  return [...found, ...containerFinds(containers, claimedPorts, new Set(fromDocker.map((service) => service.key)))].sort(
    (a, b) => (a.port ?? Infinity) - (b.port ?? Infinity)
  );
}

async function scanProcesses(): Promise<DiscoveredService[]> {
  const sockets = (await listListeningSockets()).filter((socket) => !SKIP_PORTS.has(socket.port)).slice(0, MAX_PORTS);
  const processes = await findProcessesForInodes(sockets.map((socket) => socket.inode));

  const results = await Promise.all(sockets.map((socket) => classifySocket(socket, processes.get(socket.inode))));
  return results.filter((service): service is DiscoveredService => service !== null);
}

async function classifySocket(socket: ListeningSocket, process: ProcessInfo | undefined): Promise<DiscoveredService | null> {
  const databaseName = DATABASE_NAMES.get(socket.port);
  if (databaseName) return databaseFind(socket.port, databaseName, process);

  const probe = await probePort(socket.port);
  if (probe.isHttp) return httpFind(socket.port, probe, process);

  return minecraftFind(socket.port, process);
}

function httpFind(port: number, probe: Probe, process: ProcessInfo | undefined): DiscoveredService {
  const picked = pickServiceName(
    [
      { source: "package", value: process?.packageName },
      { source: "env", value: process?.environName },
      { source: "systemd", value: process?.unitName },
      { source: "health", value: probe.bodyName },
      { source: "path", value: process?.pathName }
    ],
    port
  );
  const suggestedUrl = `http://127.0.0.1:${port}${probe.healthPath ?? "/"}`;

  return {
    command: process?.command ?? null,
    details: null,
    directory: process?.directory ?? null,
    healthPath: probe.healthPath,
    key: `port:${port}`,
    kind: "http",
    name: picked.name,
    nameSource: picked.nameSource,
    port,
    statusCode: probe.statusCode,
    suggestedTarget: suggestedUrl,
    suggestedUrl,
    via: "process"
  };
}

function databaseFind(port: number, databaseName: string, process: ProcessInfo | undefined): DiscoveredService {
  const picked = pickServiceName([{ source: "package", value: databaseName }], port);
  const target = `127.0.0.1:${port}`;

  return {
    command: process?.command ?? null,
    details: null,
    directory: process?.directory ?? null,
    healthPath: null,
    key: `port:${port}`,
    kind: "tcp",
    name: picked.name,
    nameSource: picked.nameSource,
    port,
    statusCode: null,
    suggestedTarget: target,
    suggestedUrl: target,
    via: "process"
  };
}

async function minecraftFind(port: number, process: ProcessInfo | undefined): Promise<DiscoveredService | null> {
  const target = `127.0.0.1:${port}`;
  const outcome = await pingMinecraft({ host: "127.0.0.1", port }, PROBE_TIMEOUT_MS);
  if (!outcome.ok) return null;

  const { motd, players, version } = outcome.status;

  return {
    command: process?.command ?? null,
    details: { ...(motd ? { motd } : {}), players, ...(version ? { version } : {}) },
    directory: process?.directory ?? null,
    healthPath: null,
    key: `port:${port}`,
    kind: "minecraft",
    name: motd ? motd.slice(0, 60) : "Minecraft",
    nameSource: "health",
    port,
    statusCode: null,
    suggestedTarget: target,
    suggestedUrl: target,
    via: "process"
  };
}

/** Containers that publish a web port, found by probing the port or by the `ownmanagement.health` label. */
async function scanDocker(containers: RunningContainer[]): Promise<DiscoveredService[]> {
  const results: DiscoveredService[] = [];

  for (const container of containers) {
    const port = container.ports[0];
    if (!port || SKIP_PORTS.has(port) || DATABASE_NAMES.has(port)) continue;

    const labelPath = container.labels["ownmanagement.health"];
    const probe = labelPath ? await probePath(port, labelPath) : await probePort(port);
    if (!labelPath && !probe.isHttp) continue;

    const healthPath = labelPath ?? probe.healthPath;
    const suggestedUrl = `http://127.0.0.1:${port}${healthPath ?? "/"}`;

    results.push({
      command: container.image,
      details: null,
      directory: null,
      healthPath,
      key: `docker:${container.name}`,
      kind: "http",
      name: container.labels["ownmanagement.name"] ?? container.name,
      nameSource: "docker",
      port,
      statusCode: probe.statusCode,
      suggestedTarget: suggestedUrl,
      suggestedUrl,
      via: "docker"
    });
  }

  return results;
}

/** Running containers that no other find covers: their state is the only thing there is to watch. */
function containerFinds(containers: RunningContainer[], claimedPorts: Set<number | null>, foundKeys: Set<string>): DiscoveredService[] {
  return containers
    .filter((container) => !foundKeys.has(`docker:${container.name}`) && !container.ports.some((port) => claimedPorts.has(port)))
    .map((container) => ({
      command: container.image,
      details: null,
      directory: null,
      healthPath: null,
      key: `docker:${container.name}`,
      kind: "docker" as const,
      name: container.labels["ownmanagement.name"] ?? container.name,
      nameSource: "docker" as const,
      port: container.ports[0] ?? null,
      statusCode: null,
      suggestedTarget: container.name,
      suggestedUrl: container.name,
      via: "docker" as const
    }));
}
