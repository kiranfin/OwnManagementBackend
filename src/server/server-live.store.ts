import { Injectable } from "@nestjs/common";
import { MinuteAverage, NetCounters } from "./server-samples";
import { DiscoveredService, ServerLive } from "./server.types";

/**
 * What the backend only needs in memory: the newest values and the last port scan per server, and the bookkeeping to
 * turn counters into rates per agent (one agent measures the machine for all its servers). After a restart it fills
 * again with the next report, which is at most 15 seconds away.
 */
@Injectable()
export class ServerLiveStore {
  /** Keyed by agent id. */
  readonly averages = new Map<string, MinuteAverage>();
  /** Keyed by agent id. */
  readonly counters = new Map<string, NetCounters>();
  private readonly live = new Map<string, ServerLive>();
  private readonly scans = new Map<string, DiscoveredService[]>();

  setLive(serverId: string, value: ServerLive) {
    this.live.set(serverId, value);
  }

  getLive(serverId: string): ServerLive | null {
    return this.live.get(serverId) ?? null;
  }

  setScan(serverId: string, services: DiscoveredService[]) {
    this.scans.set(serverId, services);
  }

  /** The last scan of a server, null when the agent has not sent one since the backend started. */
  getScan(serverId: string): DiscoveredService[] | null {
    return this.scans.get(serverId) ?? null;
  }

  /** Forgets what is known about a removed server. */
  forget(serverId: string) {
    this.live.delete(serverId);
    this.scans.delete(serverId);
  }

  /** Forgets the counters of an agent that lost its last server. */
  forgetAgent(agentId: string) {
    this.averages.delete(agentId);
    this.counters.delete(agentId);
  }
}
