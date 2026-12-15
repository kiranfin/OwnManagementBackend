import { AgentState } from "./server.types";

/** An agent reports every 15 seconds. After this long without a report its server counts as "Agent weg". */
export const AGENT_STALE_MS = 3 * 60 * 1000;

export function agentStateOf(lastSeenAt: Date | null, now = Date.now()): AgentState {
  if (!lastSeenAt) return "waiting";
  return now - lastSeenAt.getTime() <= AGENT_STALE_MS ? "online" : "stale";
}
