import { MonitoredService, ServiceCheck } from "@prisma/client";
import { ServiceReason, ServiceStatus } from "./server.types";

/** A service counts as offline only after this many failed checks in a row, so one hiccup does not flip it. */
const FAILS_FOR_OFFLINE = 2;

/**
 * `recent` is newest first. `agentOnline` is false when the agent of the service's server went quiet: then the
 * last check says nothing about the present, so the status is unknown instead of a stale green.
 */
export function statusOf(service: Pick<MonitoredService, "enabled">, recent: ServiceCheck[], agentOnline: boolean): ServiceStatus {
  if (!service.enabled) return "paused";
  if (!agentOnline || !recent.length) return "unknown";

  const latest = recent[0];
  if (latest.ok) return latest.slow ? "slow" : "online";

  // A missing process is clear right away, other failures need a second one in a row.
  if (latest.reason === "process_missing") return "offline";

  const failedInRow = recent.slice(0, FAILS_FOR_OFFLINE).filter((check) => !check.ok).length;
  return failedInRow >= FAILS_FOR_OFFLINE || recent.length < FAILS_FOR_OFFLINE ? "offline" : "slow";
}

/** Why a service is not fine, null while it is. */
export function reasonOf(status: ServiceStatus, recent: ServiceCheck[], agentOnline: boolean): ServiceReason | null {
  if (status === "paused") return null;
  if (!agentOnline) return "agent_offline";

  const latest = recent[0];
  return latest && !latest.ok ? ((latest.reason as ServiceReason | null) ?? "error") : null;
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
