/**
 * What the agent and the backend send each other. The backend has its own copy in `src/server/` (the agent is
 * built and shipped on its own, so it cannot import from there): keep both in step.
 */
export type ServiceExpect = "2xx" | "200" | "json";

/** What a backend is checked with: a web address, a Minecraft server, a TCP port, a systemd unit or a Docker container. */
export type CheckKind = "http" | "minecraft" | "tcp" | "systemd" | "docker";

/** Settings that only some kinds read, absent keys mean the default. */
export type CheckOptions = { followRedirects?: boolean };

export type ServiceReason =
  | "process_missing"
  | "timeout"
  | "refused"
  | "http_status"
  | "unexpected_body"
  | "error"
  | "not_minecraft"
  | "unit_missing"
  | "unit_failed"
  | "container_missing"
  | "container_stopped"
  | "docker_unreadable";

/** Extra facts a check found, which keys are there depends on the kind. */
export type CheckDetails = {
  players?: { online: number; max: number; sample: string[] };
  version?: string;
  motd?: string;
  /** ISO time the TLS certificate of an https address ends. */
  certExpiresAt?: string;
  /** Restarts since the unit or container was created, the backend turns the growth into a warning. */
  restarts?: number;
  memoryBytes?: number;
  /** ISO time the unit or container started. */
  activeSince?: string;
  redirectedTo?: string;
};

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
  details: CheckDetails | null;
};

/**
 * What one check needs. `kind`, `target` and `options` are missing from backends older than 0.14.0, which only
 * know web addresses: then `healthUrl` is the target. New backends send `healthUrl` as a copy of `target` for HTTP.
 */
export type CheckRequest = {
  kind?: CheckKind;
  target?: string;
  options?: CheckOptions | null;
  healthUrl: string;
  expect: ServiceExpect;
  timeoutMs: number;
};

/** A backend this agent checks, as the backend lists it in its answer to every report. */
export type AgentService = CheckRequest & { id: string };

export type AgentCommand =
  | ({ id: string; type: "test" } & CheckRequest)
  | ({ id: string; type: "check"; serviceId: string } & CheckRequest)
  | { id: string; type: "discover" };

export type CheckReport = Omit<HealthCheckResult, "bodyPreview"> & { serviceId: string; checkedAt: string };

/** The answer to a command: a check result for `test` and `check`, nothing for `discover`. */
export type CommandResult = { commandId: string; result: HealthCheckResult | null };

/** Where the name of a found service came from, "port" means nothing better than "Dienst auf Port N" was found. */
export type NameSource = "docker" | "package" | "env" | "systemd" | "health" | "path" | "port";

export type DiscoveredService = {
  /** "port:4100" or "docker:<container>", the backend adds the server id. */
  key: string;
  kind: CheckKind;
  via: "process" | "docker";
  name: string;
  nameSource: NameSource;
  /** Null for a container that publishes no port. */
  port: number | null;
  command: string | null;
  directory: string | null;
  healthPath: string | null;
  statusCode: number | null;
  /** What a Minecraft find answered, shown as its meta line. */
  details: CheckDetails | null;
  /** What goes into the target field: an address, `host:port` or a container name. */
  suggestedTarget: string;
  /** Same as `suggestedTarget` for web addresses, kept for backends older than 0.14.0. */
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

export type EnrollRequest = {
  code: string;
  machineId: string;
  /** `OM_TOKEN` of the existing `agent.env` of the same backend: lets a second account share this machine's agent. */
  existingToken?: string;
  info: HostInfo;
  hints: EnrollHints;
};

export type EnrollAnswer = { serverId: string; name: string; token: string };
