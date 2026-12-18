import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

// Docker keeps one `config.v2.json` per container in its data root. Reading it needs no Docker rights, only the
// read access the agent already has (CAP_DAC_READ_SEARCH), so the agent never needs the docker group or the socket,
// both of which are root equivalent.

const DEFAULT_DATA_ROOT = "/var/lib/docker";
const DAEMON_CONFIG = "/etc/docker/daemon.json";
const CGROUP_ROOT = "/sys/fs/cgroup";
/** Docker writes this when a container never started. */
const NEVER_STARTED_YEAR = 2000;

export type ContainerState = {
  id: string;
  name: string;
  image: string | null;
  labels: Record<string, string>;
  running: boolean;
  restarting: boolean;
  paused: boolean;
  startedAt: string | null;
  restartCount: number;
  /** `healthy`, `unhealthy` or `starting`, null for a container without a health check. */
  health: string | null;
  publishedPorts: number[];
};

type RawContainer = {
  ID?: string;
  Id?: string;
  Name?: string;
  RestartCount?: number;
  Config?: { Image?: string; Labels?: Record<string, string> | null };
  NetworkSettings?: { Ports?: Record<string, { HostPort?: string }[] | null> | null };
  State?: { Running?: boolean; Paused?: boolean; Restarting?: boolean; StartedAt?: string; Health?: { Status?: string } | null };
};

/** Reads the document of `config.v2.json` or of the Docker API inspect answer, both have the same fields. */
export function parseContainer(value: unknown): ContainerState | null {
  const raw = value as RawContainer | null;
  const id = raw?.ID ?? raw?.Id;
  if (!raw || typeof id !== "string" || typeof raw.Name !== "string") return null;

  const startedAt = raw.State?.StartedAt ? new Date(raw.State.StartedAt) : null;
  const validStart = startedAt && startedAt.getFullYear() > NEVER_STARTED_YEAR ? startedAt.toISOString() : null;

  return {
    health: raw.State?.Health?.Status ?? null,
    id,
    image: raw.Config?.Image ?? null,
    labels: raw.Config?.Labels ?? {},
    name: raw.Name.replace(/^\//, ""),
    paused: raw.State?.Paused === true,
    publishedPorts: publishedPorts(raw.NetworkSettings?.Ports),
    restartCount: typeof raw.RestartCount === "number" ? raw.RestartCount : 0,
    restarting: raw.State?.Restarting === true,
    running: raw.State?.Running === true,
    startedAt: validStart
  };
}

function publishedPorts(ports: NonNullable<RawContainer["NetworkSettings"]>["Ports"]): number[] {
  const result: number[] = [];

  for (const [key, mappings] of Object.entries(ports ?? {})) {
    if (!key.endsWith("/tcp")) continue;

    for (const mapping of mappings ?? []) {
      const port = Number(mapping.HostPort);
      if (Number.isInteger(port) && port > 0) result.push(port);
    }
  }

  return result;
}

/** `data-root` of the Docker daemon, the default when the file is missing or has none. */
export async function dockerDataRoot(): Promise<string> {
  try {
    const config = JSON.parse(await readFile(DAEMON_CONFIG, "utf8")) as { "data-root"?: unknown };
    return typeof config["data-root"] === "string" ? config["data-root"] : DEFAULT_DATA_ROOT;
  } catch {
    return DEFAULT_DATA_ROOT;
  }
}

/** All containers Docker knows (running or not), null when its data folder can not be read. */
export async function readContainerFiles(): Promise<ContainerState[] | null> {
  const directory = join(await dockerDataRoot(), "containers");
  let ids: string[];

  try {
    ids = await readdir(directory);
  } catch {
    return null;
  }

  const containers = await Promise.all(ids.map((id) => readContainerFile(join(directory, id, "config.v2.json"))));
  return containers.filter((container): container is ContainerState => container !== null);
}

async function readContainerFile(path: string): Promise<ContainerState | null> {
  try {
    return parseContainer(JSON.parse(await readFile(path, "utf8")));
  } catch {
    return null;
  }
}

/** Current memory of a container in bytes from its cgroup (cgroup v2), undefined when it is not there. */
export async function readContainerMemory(id: string): Promise<number | undefined> {
  for (const path of [`${CGROUP_ROOT}/system.slice/docker-${id}.scope/memory.current`, `${CGROUP_ROOT}/docker/${id}/memory.current`]) {
    try {
      const bytes = Number((await readFile(path, "utf8")).trim());
      if (Number.isFinite(bytes) && bytes >= 0) return bytes;
    } catch {
      continue;
    }
  }

  return undefined;
}
