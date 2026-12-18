import { MonitoredService, ServiceCheck } from "@prisma/client";
import { needsNewerAgent } from "./agent-state";
import { DEFAULT_CERT_WARN_DAYS, DEFAULT_RESTART_WARN_PER_HOUR, optionsOf } from "./check-options";
import { CheckDetails, CheckKind, ServiceReason, ServiceStatus, ServiceWarning } from "./server.types";

/** A service counts as offline only after this many failed checks in a row, so one hiccup does not flip it. */
const FAILS_FOR_OFFLINE = 2;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type StatusService = Pick<MonitoredService, "enabled" | "kind" | "options">;

/** What the status needs to know about the agent of the service's server. */
export type AgentFacts = { online: boolean; version: string | null };

/**
 * `recent` is newest first. When the agent of the service's server went quiet, the last check says nothing about the
 * present, so the status is unknown instead of a stale green. The same holds for a kind the agent is too old to check.
 */
export function statusOf(service: StatusService, recent: ServiceCheck[], agent: AgentFacts, now = Date.now()): ServiceStatus {
  if (!service.enabled) return "paused";
  if (!agent.online || needsNewerAgent(service.kind as CheckKind, agent.version) || !recent.length) return "unknown";

  const latest = recent[0];
  if (latest.ok) {
    if (warningOf(service, recent, now)) return "warning";
    return latest.slow ? "slow" : "online";
  }

  // A missing process is clear right away, other failures need a second one in a row.
  if (latest.reason === "process_missing") return "offline";

  const failedInRow = recent.slice(0, FAILS_FOR_OFFLINE).filter((check) => !check.ok).length;
  return failedInRow >= FAILS_FOR_OFFLINE || recent.length < FAILS_FOR_OFFLINE ? "offline" : "slow";
}

/** Why a service is not fine, null while it is. */
export function reasonOf(status: ServiceStatus, recent: ServiceCheck[], agent: AgentFacts, kind: string): ServiceReason | null {
  if (status === "paused") return null;
  if (!agent.online) return "agent_offline";
  if (needsNewerAgent(kind as CheckKind, agent.version)) return "agent_outdated";

  const latest = recent[0];
  return latest && !latest.ok ? ((latest.reason as ServiceReason | null) ?? "error") : null;
}

/**
 * Online but something needs attention: the certificate ends soon, the Minecraft server is full, the service
 * restarts in a loop. Only a fine newest check can warn, a failed one is a failure and not a warning.
 */
export function warningOf(service: Pick<MonitoredService, "kind" | "options">, recent: ServiceCheck[], now = Date.now()): ServiceWarning | null {
  const latest = recent[0];
  if (!latest?.ok) return null;

  const details = (latest.details as CheckDetails | null) ?? {};
  const options = optionsOf(service.options);

  switch (service.kind) {
    case "http": {
      const warnDays = options.certWarnDays ?? DEFAULT_CERT_WARN_DAYS;
      if (!warnDays || !details.certExpiresAt) return null;
      return new Date(details.certExpiresAt).getTime() - now < warnDays * DAY_MS ? "cert_expiring" : null;
    }
    case "minecraft":
      return details.players && details.players.max > 0 && details.players.online >= details.players.max ? "full" : null;
    case "systemd":
    case "docker":
      return restartsInLastHour(recent, now) > (options.restartWarnPerHour ?? DEFAULT_RESTART_WARN_PER_HOUR) ? "restarting" : null;
    default:
      return null;
  }
}

/** How much the restart counter grew within the last hour. The counter starts again when a container is recreated, that counts as no growth. */
export function restartsInLastHour(recent: ServiceCheck[], now = Date.now()): number {
  const counts = recent
    .filter((check) => now - check.checkedAt.getTime() <= HOUR_MS)
    .map((check) => (check.details as CheckDetails | null)?.restarts)
    .filter((count): count is number => typeof count === "number");
  if (counts.length < 2) return 0;

  return Math.max(0, counts[0] - counts[counts.length - 1]);
}

/** Start of the current outage, null while the newest check is fine. `recent` is newest first. */
export function failingSince(recent: ServiceCheck[]) {
  if (!recent.length || recent[0].ok) return null;

  let first = recent[0];
  for (const check of recent) {
    if (check.ok) break;
    first = check;
  }
  return first.checkedAt.toISOString();
}
