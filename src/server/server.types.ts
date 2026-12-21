import { HexColor } from "../common/user-color";
export type MetricRange = "1h" | "24h" | "7d";

export const SERVER_COLORS = ["blue", "teal", "plum", "amber", "green", "red", "stone"] as const;
/** A named color or one picked on the color wheel. */
export type ServerColor = (typeof SERVER_COLORS)[number] | HexColor;

export type ServiceExpect = "2xx" | "200" | "json";
export type ServiceSource = "manual" | "discovered";

/** What a backend is checked with: a web address, a Minecraft server, a TCP port, a systemd unit or a Docker container. */
export const CHECK_KINDS = ["http", "minecraft", "tcp", "systemd", "docker"] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

/** `warning` is online with something that needs attention, see `ServiceWarning`. */
export type ServiceStatus = "online" | "slow" | "warning" | "offline" | "unknown" | "paused";

/** What an agent can report as the reason of a failed check. Copy of `agent/types.ts`. */
export const AGENT_REASONS = [
  "process_missing",
  "timeout",
  "refused",
  "http_status",
  "unexpected_body",
  "error",
  "not_minecraft",
  "unit_missing",
  "unit_failed",
  "container_missing",
  "container_stopped",
  "docker_unreadable"
] as const;
export type AgentReason = (typeof AGENT_REASONS)[number];

/** `agent_offline` and `agent_outdated` are never sent by an agent, the backend derives them. */
export type ServiceReason = AgentReason | "agent_offline" | "agent_outdated";

/** Why an online service shows a warning: the certificate ends soon, the Minecraft server is full, a service restarts in a loop. */
export type ServiceWarning = "cert_expiring" | "full" | "restarting";

/** Extra facts a check found, which keys are there depends on the kind. Copy of `agent/types.ts`. */
export type CheckDetails = {
  players?: { online: number; max: number; sample: string[] };
  version?: string;
  motd?: string;
  /** ISO time the TLS certificate of an https address ends. */
  certExpiresAt?: string;
  /** Restarts since the unit or container was created. */
  restarts?: number;
  memoryBytes?: number;
  /** ISO time the unit or container started. */
  activeSince?: string;
  redirectedTo?: string;
};

/** What an agent measured for one check. */
export type HealthCheckResult = {
  ok: boolean;
  slow: boolean;
  statusCode: number | null;
  latencyMs: number | null;
  error: string | null;
  reason: AgentReason | null;
  /** Only known for local addresses on Linux: is anything listening on the port. */
  processRunning: boolean | null;
  /** Start of the answer body, only filled for a test run from the add sheet. */
  bodyPreview: string | null;
  /** Missing from agents older than 1.4.0. */
  details: CheckDetails | null;
};

/** Where the name of a found service came from, "port" means no real name was found. Copy of `agent/types.ts`. */
export type NameSource = "docker" | "package" | "env" | "systemd" | "health" | "path" | "port";

/** A backend the agent found on its machine. `key` carries the server id, so "Ignorieren" is per server. */
export type DiscoveredService = {
  /** Stable id for "Ignorieren": "<serverId>:port:4100" or "<serverId>:docker:<container>". */
  key: string;
  kind: CheckKind;
  via: "process" | "docker";
  name: string;
  nameSource: NameSource;
  /** Null for a container that publishes no port. */
  port: number | null;
  command: string | null;
  directory: string | null;
  /** Health path that answered with 2xx, null when none did. */
  healthPath: string | null;
  statusCode: number | null;
  /** What a Minecraft find answered (version, players), null for the other kinds. */
  details: CheckDetails | null;
  /** What goes into the target field: an address, `host:port` or a container name. */
  suggestedTarget: string;
};

/** Machine facts the agent reports with every report. */
export type ServerHostInfo = {
  hostname: string | null;
  os: string | null;
  kernel: string | null;
  cpuCount: number | null;
  memTotal: number | null;
  diskTotal: number | null;
  /** ISO time of the last boot. */
  bootedAt: string | null;
};

export type AgentState = "waiting" | "online" | "stale";

export type ServerLive = {
  cpu: number | null;
  memUsed: number | null;
  memTotal: number | null;
  diskUsed: number | null;
  diskTotal: number | null;
  load: number | null;
  /** Bytes per second. */
  netIn: number | null;
  netOut: number | null;
  at: string;
};

export type ServiceCounts = { total: number; online: number; slow: number; offline: number };

export type ServerView = {
  id: string;
  name: string;
  short: string;
  color: ServerColor;
  provider: string | null;
  location: string | null;
  address: string | null;
  agent: {
    state: AgentState;
    lastSeenAt: string | null;
    version: string | null;
    outdated: boolean;
    /** The agent also reports for another account. Only that fact, never the other account's name or backends. */
    sharedWithOtherAccounts: boolean;
  };
  info: ServerHostInfo | null;
  live: ServerLive | null;
  traffic: { month: string | null; inBytes: number; outBytes: number };
  counts: ServiceCounts;
};

export type UptimeDay = {
  /** YYYY-MM-DD in APP_TIME_ZONE. */
  day: string;
  state: "ok" | "slow" | "fail" | "none";
  uptime: number | null;
};

export type MetricSeries = {
  key: "cpu" | "mem" | "netIn" | "netOut";
  /** [timestamp in ms, value]. cpu and mem are percent, the network series bytes per second. */
  points: [number, number][];
};

export type ServerMetrics = {
  range: MetricRange;
  stepSeconds: number;
  series: MetricSeries[];
};
