import { localPort, listeningPorts } from "./proc-net";
import { HealthCheckResult, ServiceExpect } from "./server.types";

/** Above this a successful check counts as "Langsam". */
export const SLOW_MS = 1500;
const BODY_PREVIEW_CHARS = 200;
const HEALTHY_WORDS = ["ok", "up", "healthy", "pass"];

export type CheckTarget = {
  healthUrl: string;
  expect: ServiceExpect;
  timeoutMs: number;
};

/**
 * One health check. Never throws, failures end up in the result.
 * `ports` can be passed in when many checks run at once, so /proc is read only once.
 */
export async function runHealthCheck(target: CheckTarget, ports?: Set<number> | null): Promise<HealthCheckResult> {
  const port = localPort(target.healthUrl);
  const listening = ports === undefined ? await listeningPorts() : ports;
  const processRunning = port !== null && listening ? listening.has(port) : null;
  const started = Date.now();

  if (processRunning === false) {
    return failure("process_missing", `Auf Port ${port} läuft kein Prozess`, null, null, processRunning, null);
  }

  let response: Response;

  try {
    response = await fetch(target.healthUrl, {
      headers: { Accept: "application/json, text/plain, */*" },
      redirect: "manual",
      signal: AbortSignal.timeout(target.timeoutMs)
    });
  } catch (error) {
    const latency = Date.now() - started;
    const cause = (error as { cause?: { code?: string } }).cause?.code;

    if ((error as Error).name === "TimeoutError" || (error as Error).name === "AbortError") {
      return failure("timeout", `Keine Antwort nach ${target.timeoutMs / 1000} s`, null, latency, processRunning, null);
    }
    if (cause === "ECONNREFUSED") {
      return failure("refused", "Verbindung abgelehnt", null, latency, processRunning, null);
    }

    return failure("error", cause ?? (error instanceof Error ? error.message : String(error)), null, latency, processRunning, null);
  }

  const latencyMs = Date.now() - started;
  let body = "";

  try {
    body = (await response.text()).slice(0, 4000);
  } catch {
    body = "";
  }

  const preview = body ? body.slice(0, BODY_PREVIEW_CHARS) : null;
  const statusOk = target.expect === "200" ? response.status === 200 : response.status >= 200 && response.status < 300;

  if (!statusOk) {
    return failure("http_status", `Status ${response.status}`, response.status, latencyMs, processRunning, preview);
  }

  if (target.expect === "json" && !looksHealthy(body)) {
    return failure("unexpected_body", "Antwort enthält kein status: ok", response.status, latencyMs, processRunning, preview);
  }

  return {
    bodyPreview: preview,
    error: null,
    latencyMs,
    ok: true,
    processRunning,
    reason: null,
    slow: latencyMs > SLOW_MS,
    statusCode: response.status
  };
}

function looksHealthy(body: string) {
  try {
    const parsed = JSON.parse(body) as { status?: unknown };
    return typeof parsed.status === "string" && HEALTHY_WORDS.includes(parsed.status.toLowerCase());
  } catch {
    return false;
  }
}

function failure(
  reason: NonNullable<HealthCheckResult["reason"]>,
  error: string,
  statusCode: number | null,
  latencyMs: number | null,
  processRunning: boolean | null,
  bodyPreview: string | null
): HealthCheckResult {
  return { bodyPreview, error, latencyMs, ok: false, processRunning, reason, slow: false, statusCode };
}
