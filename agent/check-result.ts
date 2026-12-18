import { CheckDetails, HealthCheckResult } from "./types";

/** Above this a successful check counts as "Langsam". */
export const SLOW_MS = 1500;

type Failure = {
  reason: NonNullable<HealthCheckResult["reason"]>;
  error: string;
  statusCode?: number | null;
  latencyMs?: number | null;
  processRunning?: boolean | null;
  bodyPreview?: string | null;
  details?: CheckDetails | null;
};

/** A failed check. Every check kind builds its failures here, so the result always has the same shape. */
export function failure(input: Failure): HealthCheckResult {
  return {
    bodyPreview: input.bodyPreview ?? null,
    details: input.details ?? null,
    error: input.error,
    latencyMs: input.latencyMs ?? null,
    ok: false,
    processRunning: input.processRunning ?? null,
    reason: input.reason,
    slow: false,
    statusCode: input.statusCode ?? null
  };
}

type Success = {
  latencyMs: number | null;
  statusCode?: number | null;
  processRunning?: boolean | null;
  bodyPreview?: string | null;
  details?: CheckDetails | null;
  /** Kinds without a latency (systemd, docker) are never slow. */
  slow?: boolean;
};

export function success(input: Success): HealthCheckResult {
  return {
    bodyPreview: input.bodyPreview ?? null,
    details: input.details ?? null,
    error: null,
    latencyMs: input.latencyMs,
    ok: true,
    processRunning: input.processRunning ?? null,
    reason: null,
    slow: input.slow ?? (input.latencyMs !== null && input.latencyMs > SLOW_MS),
    statusCode: input.statusCode ?? null
  };
}

export function timeoutText(timeoutMs: number) {
  return `Keine Antwort nach ${timeoutMs / 1000} s`;
}
