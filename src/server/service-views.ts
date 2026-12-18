import { ServiceCheck } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CheckOptions } from "./check-options";
import { CheckDetails, CheckKind, ServiceExpect, ServiceReason, ServiceSource, ServiceStatus, ServiceWarning } from "./server.types";

/**
 * Checks read per service. The app gets the newest 40 (30 for the strip in the list, 40 for the chart in the detail
 * sheet), the rest is for the restart warning, which looks at the last hour (60 checks plus one in case of a late one).
 */
const RECENT_CHECKS = 70;
export const VIEW_CHECKS = 40;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export type ServiceView = {
  id: string;
  serverId: string;
  name: string;
  kind: CheckKind;
  /** A URL, `host:port`, a systemd unit or a container name, depending on `kind`. */
  target: string;
  /** The settings of the kind with the defaults filled in. */
  options: CheckOptions;
  expect: ServiceExpect;
  timeoutMs: number;
  enabled: boolean;
  source: ServiceSource;
  status: ServiceStatus;
  reason: ServiceReason | null;
  /** Why the status is `warning`, null otherwise. */
  warning: ServiceWarning | null;
  /** What the newest check found out (players, version, certificate end, restarts, memory), null before the first one. */
  details: CheckDetails | null;
  /** Minecraft only: the highest player count of each of the last 24 hours, oldest first. Null for the other kinds. */
  players24h: number[] | null;
  lastCheck: {
    checkedAt: string;
    ok: boolean;
    statusCode: number | null;
    latencyMs: number | null;
    error: string | null;
    processRunning: boolean | null;
  } | null;
  lastOkAt: string | null;
  /** Start of the current outage, null while online. */
  failingSince: string | null;
  uptime24h: number | null;
  uptime7d: number | null;
  avgLatency24h: number | null;
  /** Oldest first. */
  recent: { checkedAt: string; state: "ok" | "slow" | "fail"; latencyMs: number | null }[];
};

type CountRow = { serviceId: string; ok: boolean; _count: { _all: number } };

/** Newest checks per service, in the order of `ids`, each newest first. */
export function loadRecentChecks(prisma: PrismaService, ids: string[]): Promise<ServiceCheck[][]> {
  return Promise.all(ids.map((serviceId) => prisma.serviceCheck.findMany({ orderBy: { checkedAt: "desc" }, take: RECENT_CHECKS, where: { serviceId } })));
}

/** Uptime shares, average latency and last ok time of the given services, from the stored checks. */
export async function loadUptime(prisma: PrismaService, ids: string[]) {
  const now = Date.now();
  const [day, week, lastOk] = await Promise.all([
    prisma.serviceCheck.groupBy({
      _avg: { latencyMs: true },
      _count: { _all: true },
      by: ["serviceId", "ok"],
      where: { checkedAt: { gte: new Date(now - DAY_MS) }, serviceId: { in: ids } }
    }),
    prisma.serviceCheck.groupBy({
      _count: { _all: true },
      by: ["serviceId", "ok"],
      where: { checkedAt: { gte: new Date(now - WEEK_MS) }, serviceId: { in: ids } }
    }),
    prisma.serviceCheck.groupBy({ _max: { checkedAt: true }, by: ["serviceId"], where: { ok: true, serviceId: { in: ids } } })
  ]);

  return {
    avgLatency24h: (id: string) => {
      const latency = day.find((row) => row.serviceId === id && row.ok)?._avg.latencyMs ?? null;
      return latency === null ? null : Math.round(latency);
    },
    lastOkAt: (id: string) => lastOk.find((row) => row.serviceId === id)?._max.checkedAt?.toISOString() ?? null,
    uptime24h: (id: string) => share(day, id),
    uptime7d: (id: string) => share(week, id)
  };
}

function share(rows: CountRow[], id: string) {
  const own = rows.filter((row) => row.serviceId === id);
  const total = own.reduce((sum, row) => sum + row._count._all, 0);
  const ok = own.find((row) => row.ok)?._count._all ?? 0;
  return total ? Math.round((ok / total) * 1000) / 10 : null;
}
