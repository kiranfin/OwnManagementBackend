import { FinanceConnectionKind, FinanceConnectionStatus } from "@prisma/client";
import { FINTS_SYNC_INTERVAL_MS, SCALABLE_SYNC_INTERVAL_MS } from "./finance.constants";

export type DueInput = { kind: FinanceConnectionKind; lastAttemptAt: Date | null; status: FinanceConnectionStatus };

const INTERVAL_MS: Record<FinanceConnectionKind, number> = { FINTS: FINTS_SYNC_INTERVAL_MS, SCALABLE: SCALABLE_SYNC_INTERVAL_MS };

/**
 * A connection is read again after its interval. One that waits for the person (approval or a new login) is left
 * alone, asking again would only repeat the push. A failing one is tried again at the same pace, not every tick.
 */
export function isDue(connection: DueInput, now: Date): boolean {
  if (connection.status === FinanceConnectionStatus.EXPIRED || connection.status === FinanceConnectionStatus.NEEDS_APPROVAL) return false;

  return connection.lastAttemptAt === null || now.getTime() - connection.lastAttemptAt.getTime() >= INTERVAL_MS[connection.kind];
}
