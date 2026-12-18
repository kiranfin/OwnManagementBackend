import { Server } from "@prisma/client";
import { agentStateOf } from "./agent-state";
import { ServerColor, ServerHostInfo, ServerLive, ServerView, ServiceCounts } from "./server.types";

export const EMPTY_COUNTS: ServiceCounts = { offline: 0, online: 0, slow: 0, total: 0 };

/**
 * The app's picture of one server: the row, the newest live values and the counts of its backends.
 * `sharedWithOtherAccounts` only says that the agent also reports for another account, never whose.
 */
export function toServerView(
  server: Server,
  live: ServerLive | null,
  counts: ServiceCounts,
  latestAgentVersion: string | null,
  sharedWithOtherAccounts: boolean,
  now = Date.now()
): ServerView {
  return {
    address: server.address,
    agent: {
      lastSeenAt: server.lastSeenAt?.toISOString() ?? null,
      outdated: Boolean(latestAgentVersion && server.agentVersion && server.agentVersion !== latestAgentVersion),
      sharedWithOtherAccounts,
      state: agentStateOf(server.lastSeenAt, now),
      version: server.agentVersion
    },
    color: server.color as ServerColor,
    counts,
    id: server.id,
    info: (server.info as ServerHostInfo | null) ?? null,
    live,
    location: server.location,
    name: server.name,
    provider: server.provider,
    short: server.short,
    traffic: { inBytes: Number(server.trafficInBytes), month: server.trafficMonth, outBytes: Number(server.trafficOutBytes) }
  };
}
