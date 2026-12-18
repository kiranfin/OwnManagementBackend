import { AgentState, CheckKind } from "./server.types";

/** An agent reports every 15 seconds. After this long without a report its server counts as "Agent weg". */
export const AGENT_STALE_MS = 3 * 60 * 1000;

/** The first agent that can check more than web addresses. */
export const KINDS_AGENT_VERSION = "1.4.0";

export function agentStateOf(lastSeenAt: Date | null, now = Date.now()): AgentState {
  if (!lastSeenAt) return "waiting";
  return now - lastSeenAt.getTime() <= AGENT_STALE_MS ? "online" : "stale";
}

/** Is `version` (`MAJOR.MINOR.PATCH`) at least `minimum`. An unknown version never is. */
export function versionAtLeast(version: string | null, minimum: string): boolean {
  if (!version) return false;

  const have = version.split(".").map(Number);
  const need = minimum.split(".").map(Number);

  for (let index = 0; index < need.length; index += 1) {
    const difference = (have[index] ?? 0) - need[index];
    if (Number.isNaN(difference)) return false;
    if (difference !== 0) return difference > 0;
  }

  return true;
}

/** Only agents from 1.4.0 on know the kinds besides web addresses. */
export function needsNewerAgent(kind: CheckKind, agentVersion: string | null): boolean {
  return kind !== "http" && !versionAtLeast(agentVersion, KINDS_AGENT_VERSION);
}
