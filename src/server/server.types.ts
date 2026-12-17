export type MetricRange = "1h" | "24h" | "7d";

export const SERVER_COLORS = ["blue", "teal", "plum", "amber", "green", "red", "stone"] as const;
export type ServerColor = (typeof SERVER_COLORS)[number];

export type ServiceExpect = "2xx" | "200" | "json";
export type ServiceSource = "manual" | "discovered";
export type ServiceStatus = "online" | "slow" | "offline" | "unknown" | "paused";
export type ServiceReason = "process_missing" | "timeout" | "refused" | "http_status" | "unexpected_body" | "error" | "agent_offline";

/** What an agent measured for one check. `agent_offline` is never sent by an agent, the backend derives it. */
export type HealthCheckResult = {
  ok: boolean;
  slow: boolean;
  statusCode: number | null;
  latencyMs: number | null;
  error: string | null;
  reason: Exclude<ServiceReason, "agent_offline"> | null;
  /** Only known for local URLs on Linux: is anything listening on the port. */
  processRunning: boolean | null;
  /** Start of the answer body, only filled for a test run from the add sheet. */
  bodyPreview: string | null;
};

/** Where the name of a found service came from, "port" means no real name was found. Copy of `agent/types.ts`. */
export type NameSource = "docker" | "package" | "env" | "systemd" | "health" | "path" | "port";

/** A backend the agent found on its machine. `key` carries the server id, so "Ignorieren" is per server. */
export type DiscoveredService = {
  /** Stable id for "Ignorieren": "<serverId>:port:4100" or "<serverId>:docker:<container>". */
  key: string;
  via: "process" | "docker";
  name: string;
  nameSource: NameSource;
  port: number;
  command: string | null;
  directory: string | null;
  /** Health path that answered with 2xx, null when none did. */
  healthPath: string | null;
  statusCode: number | null;
  suggestedUrl: string;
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
  agent: { state: AgentState; lastSeenAt: string | null; version: string | null; outdated: boolean };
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
