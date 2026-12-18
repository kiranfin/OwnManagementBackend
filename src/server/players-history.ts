import { PrismaService } from "../prisma/prisma.service";
import { CheckDetails } from "./server.types";

const HOUR_MS = 60 * 60 * 1000;
export const PLAYER_HOURS = 24;

type PlayerRow = { checkedAt: Date; details: unknown };

/**
 * The highest player count per hour over the last 24 hours, oldest hour first. The hours are rolling (the last
 * one ends now), an hour without a check counts as 0.
 */
export function hourlyMax(rows: PlayerRow[], now = Date.now()): number[] {
  const buckets: number[] = Array.from({ length: PLAYER_HOURS }, () => 0);

  for (const row of rows) {
    const online = (row.details as CheckDetails | null)?.players?.online;
    const hoursAgo = Math.floor((now - row.checkedAt.getTime()) / HOUR_MS);
    if (typeof online !== "number" || hoursAgo < 0 || hoursAgo >= PLAYER_HOURS) continue;

    const index = PLAYER_HOURS - 1 - hoursAgo;
    buckets[index] = Math.max(buckets[index], online);
  }

  return buckets;
}

/** The player history of several Minecraft services from one query, by service id. */
export async function loadPlayerHistory(prisma: PrismaService, serviceIds: string[], now = Date.now()): Promise<Map<string, number[]>> {
  if (!serviceIds.length) return new Map();

  const rows = await prisma.serviceCheck.findMany({
    select: { checkedAt: true, details: true, serviceId: true },
    where: { checkedAt: { gte: new Date(now - PLAYER_HOURS * HOUR_MS) }, ok: true, serviceId: { in: serviceIds } }
  });

  return new Map(serviceIds.map((id) => [id, hourlyMax(rows.filter((row) => row.serviceId === id), now)]));
}
