/**
 * What the agent and the backend send each other. The backend has its own copy in `src/server/` (the agent is
 * built and shipped on its own, so it cannot import from there): keep both in step.
 */
export type ServiceExpect = "2xx" | "200" | "json";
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
  /** Start of the answer body. Only sent for a test from the add sheet. */
  bodyPreview: string | null;
};

/** A backend this agent checks, as the backend lists it in its answer to every report. */
export type AgentService = { id: string; healthUrl: string; expect: ServiceExpect; timeoutMs: number };

export type AgentCommand =
  | { id: string; type: "test"; healthUrl: string; expect: ServiceExpect; timeoutMs: number }
  | { id: string; type: "check"; serviceId: string; healthUrl: string; expect: ServiceExpect; timeoutMs: number }
  | { id: string; type: "discover" };

export type CheckReport = Omit<HealthCheckResult, "bodyPreview"> & { serviceId: string; checkedAt: string };

/** The answer to a command: a check result for `test` and `check`, nothing for `discover`. */
export type CommandResult = { commandId: string; result: HealthCheckResult | null };

/** Where the name of a found service came from, "port" means nothing better than "Dienst auf Port N" was found. */
export type NameSource = "docker" | "package" | "env" | "systemd" | "health" | "path" | "port";

export type DiscoveredService = {
  /** "port:4100" or "docker:<container>", the backend adds the server id. */
  key: string;
  via: "process" | "docker";
  name: string;
  nameSource: NameSource;
  port: number;
  command: string | null;
  directory: string | null;
  healthPath: string | null;
  statusCode: number | null;
  suggestedUrl: string;
};

export type HostInfo = {
  hostname: string | null;
  os: string | null;
  kernel: string | null;
  cpuCount: number | null;
  memTotal: number | null;
  diskTotal: number | null;
  bootedAt: string | null;
};

export type Stats = {
  /** Percent over the time since the previous reading, null for the first one. */
  cpu: number | null;
  load: number | null;
  memory: { totalBytes: number; availableBytes: number } | null;
  disk: { totalBytes: number; freeBytes: number } | null;
  net: { rxBytes: number; txBytes: number } | null;
};

export type AgentReport = {
  version: string;
  info: HostInfo;
  stats: Stats;
  checks: CheckReport[];
  discovered?: DiscoveredService[];
  results?: CommandResult[];
};

/** The backend's answer to a report: what to check and how often. */
export type AgentAnswer = {
  services: AgentService[];
  checkEverySeconds: number;
  discoverEverySeconds: number;
  latestVersion: string | null;
};

/** What the machine tells about itself when it connects, to guess the provider. The address is what the user entered. */
export type EnrollHints = {
  /** DMI `sys_vendor`, for example "Hetzner". */
  vendor: string | null;
  /** DMI `product_name` or the device tree model of a Raspberry Pi. */
  model: string | null;
};

export type EnrollRequest = { code: string; machineId: string; info: HostInfo; hints: EnrollHints };

export type EnrollAnswer = { serverId: string; name: string; token: string };
