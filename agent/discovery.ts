import { listContainers } from "./docker-client";
import { findProcessesForInodes, listListeningSockets } from "./proc-net";
import { nameFromHealthBody, pickServiceName } from "./service-name";
import { DiscoveredService } from "./types";

const PROBE_TIMEOUT_MS = 1500;
const MAX_PORTS = 40;
/** Enough for a JSON health answer or the head of an HTML page, where the title is. */
const MAX_BODY_BYTES = 4096;
/** Tried in this order, the first 2xx wins. */
const HEALTH_PATHS = ["/api/health", "/health", "/healthz", "/status", "/"];
/** Never HTTP backends worth monitoring: ssh, mail, dns, web server, databases, caches. */
const SKIP_PORTS = new Set([22, 25, 53, 80, 443, 3306, 5432, 5433, 6379, 11211, 27017]);

type Probe = { isHttp: boolean; healthPath: string | null; statusCode: number | null; bodyName: string | null };

/**
 * Finds HTTP services on this machine. The backend leaves out what is monitored or dismissed already.
 * Source one (always): listening ports from /proc, mapped to their process. Source two (when a Docker socket is
 * reachable): running containers with published ports, labels `ownmanagement.name` and `ownmanagement.health`
 * set the name and the health path.
 */
export async function scanServices(dockerHost: string | undefined): Promise<DiscoveredService[]> {
  const [fromDocker, fromProcesses] = await Promise.all([scanDocker(dockerHost), scanProcesses()]);
  const dockerPorts = new Set(fromDocker.map((service) => service.port));

  // A published container port also shows up as a listening docker-proxy process, the container entry wins.
  return [...fromDocker, ...fromProcesses.filter((service) => !dockerPorts.has(service.port))].sort((a, b) => a.port - b.port);
}

async function scanProcesses(): Promise<DiscoveredService[]> {
  const sockets = (await listListeningSockets()).filter((socket) => !SKIP_PORTS.has(socket.port)).slice(0, MAX_PORTS);
  const processes = await findProcessesForInodes(sockets.map((socket) => socket.inode));

  const results = await Promise.all(
    sockets.map(async (socket): Promise<DiscoveredService | null> => {
      const probe = await probePort(socket.port);
      if (!probe.isHttp) return null;

      const process = processes.get(socket.inode);
      const picked = pickServiceName(
        [
          { source: "package", value: process?.packageName },
          { source: "env", value: process?.environName },
          { source: "systemd", value: process?.unitName },
          { source: "health", value: probe.bodyName },
          { source: "path", value: process?.pathName }
        ],
        socket.port
      );

      return {
        command: process?.command ?? null,
        directory: process?.directory ?? null,
        healthPath: probe.healthPath,
        key: `port:${socket.port}`,
        name: picked.name,
        nameSource: picked.nameSource,
        port: socket.port,
        statusCode: probe.statusCode,
        suggestedUrl: `http://127.0.0.1:${socket.port}${probe.healthPath ?? "/"}`,
        via: "process"
      };
    })
  );

  return results.filter((service): service is DiscoveredService => service !== null);
}

async function scanDocker(dockerHost: string | undefined): Promise<DiscoveredService[]> {
  const containers = await listContainers(dockerHost);
  if (!containers) return [];

  const results: DiscoveredService[] = [];

  for (const container of containers) {
    if (container.State !== "running") continue;

    const port = container.Ports.find((entry) => entry.Type === "tcp" && entry.PublicPort)?.PublicPort;
    if (!port || SKIP_PORTS.has(port)) continue;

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
      nameSource: "docker",
      port,
      statusCode: probe.statusCode,
      suggestedUrl: `http://127.0.0.1:${port}${healthPath ?? "/"}`,
      via: "docker"
    });
  }

  return results;
}

async function probePort(port: number): Promise<Probe> {
  let isHttp = false;
  let firstStatus: number | null = null;

  for (const path of HEALTH_PATHS) {
    const result = await probePath(port, path);

    if (result.statusCode === null) {
      // Not HTTP at all (or nothing answering), no point in trying more paths.
      if (!isHttp) return { bodyName: null, healthPath: null, isHttp: false, statusCode: null };
      continue;
    }

    isHttp = true;
    firstStatus ??= result.statusCode;
    if (result.healthPath) return result;
  }

  return { bodyName: null, healthPath: null, isHttp, statusCode: firstStatus };
}

async function probePath(port: number, path: string): Promise<Probe> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
    });
    const ok = response.status >= 200 && response.status < 300;
    const bodyName = ok ? nameFromHealthBody(await readBodyStart(response)) : null;
    if (!ok) await response.body?.cancel();

    return { bodyName, healthPath: ok ? path : null, isHttp: true, statusCode: response.status };
  } catch {
    return { bodyName: null, healthPath: null, isHttp: false, statusCode: null };
  }
}

/** Reads the first bytes of an answer and drops the rest, a health answer can be a large page. Leaving the loop cancels the stream. */
async function readBodyStart(response: Response): Promise<string> {
  const body = response.body as unknown as AsyncIterable<Uint8Array> | null;
  const chunks: Uint8Array[] = [];
  let size = 0;

  for await (const chunk of body ?? []) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= MAX_BODY_BYTES) break;
  }

  return Buffer.concat(chunks).subarray(0, MAX_BODY_BYTES).toString("utf8");
}
