export type MetricType = "cpu" | "network" | "disk";
export type MetricRange = "1h" | "24h" | "7d";

export type ServerInfo = {
  id: number;
  name: string;
  /** Hetzner status: running, off, starting, stopping, initializing, migrating, rebuilding, deleting, unknown. */
  status: string;
  created: string;
  type: { name: string; cores: number; memoryGb: number; diskGb: number };
  location: { city: string; code: string; country: string };
  ipv4: string | null;
  ipv6: string | null;
  image: string | null;
  traffic: { includedBytes: number | null; outgoingBytes: number | null; ingoingBytes: number | null };
};

/** Values the backend reads on the machine it runs on. null when not available (for example on Windows). */
export type SystemStats = {
  platform: string;
  hostname: string;
  cpuCount: number;
  /** Whole machine, 0 to 100, measured over the last sample interval. */
  cpuPercent: number | null;
  load: [number, number, number] | null;
  uptimeSeconds: number;
  memory: { totalBytes: number; availableBytes: number } | null;
  disk: { path: string; totalBytes: number; freeBytes: number } | null;
};

export type ServerOverview = {
  /** False when HETZNER_API_TOKEN is missing. */
  hetznerConfigured: boolean;
  hetznerError: string | null;
  server: ServerInfo | null;
  system: SystemStats;
  updatedAt: string;
};

export type MetricSeries = {
  key: "cpu" | "in" | "out" | "read" | "write";
  /** [timestamp in ms, value]. */
  points: [number, number][];
};

export type ServerMetrics = {
  type: MetricType;
  range: MetricRange;
  stepSeconds: number;
  /** cpu: percent as Hetzner reports it. network and disk: bytes per second. */
  unit: "percent" | "bytesPerSecond";
  series: MetricSeries[];
};

export type ServiceExpect = "2xx" | "200" | "json";
export type ServiceSource = "self" | "manual" | "discovered";
export type ServiceStatus = "online" | "slow" | "offline" | "unknown" | "paused";
export type ServiceReason = "process_missing" | "timeout" | "refused" | "http_status" | "unexpected_body" | "error";

export type HealthCheckResult = {
  ok: boolean;
  slow: boolean;
  statusCode: number | null;
  latencyMs: number | null;
  error: string | null;
  reason: ServiceReason | null;
  /** Only known for local URLs on Linux: is anything listening on the port. */
  processRunning: boolean | null;
  bodyPreview: string | null;
};

export type DiscoveredService = {
  /** Stable id for "Ignorieren": "port:4100" or "docker:<container>". */
  key: string;
  via: "process" | "docker";
  name: string;
  port: number;
  command: string | null;
  directory: string | null;
  /** Health path that answered with 2xx, null when none did. */
  healthPath: string | null;
  statusCode: number | null;
  suggestedUrl: string;
};
