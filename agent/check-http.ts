import { readCertExpiry, CertReader } from "./cert-expiry";
import { failure, success, timeoutText } from "./check-result";
import { listeningPorts, localPort } from "./proc-net";
import { CheckDetails, CheckOptions, HealthCheckResult, ServiceExpect } from "./types";

const BODY_PREVIEW_CHARS = 200;
const HEALTHY_WORDS = ["ok", "up", "healthy", "pass"];

export type HttpTarget = {
  url: string;
  expect: ServiceExpect;
  timeoutMs: number;
  options: CheckOptions | null;
};

/**
 * The check of the Webseite kind. Never throws, failures end up in the result.
 * `ports` can be passed in when many checks run at once, so /proc is read only once.
 */
export async function runHttpCheck(
  target: HttpTarget,
  ports?: Set<number> | null,
  readCert: CertReader = readCertExpiry
): Promise<HealthCheckResult> {
  const port = localPort(target.url);
  const listening = ports === undefined ? await listeningPorts() : ports;
  const processRunning = port !== null && listening ? listening.has(port) : null;
  const started = Date.now();

  if (processRunning === false) {
    return failure({ error: `Auf Port ${port} läuft kein Prozess`, processRunning, reason: "process_missing" });
  }

  let response: Response;

  try {
    response = await fetch(target.url, {
      headers: { Accept: "application/json, text/plain, */*" },
      redirect: target.options?.followRedirects ? "follow" : "manual",
      signal: AbortSignal.timeout(target.timeoutMs)
    });
  } catch (error) {
    const latencyMs = Date.now() - started;
    const cause = (error as { cause?: { code?: string } }).cause?.code;

    if ((error as Error).name === "TimeoutError" || (error as Error).name === "AbortError") {
      return failure({ error: timeoutText(target.timeoutMs), latencyMs, processRunning, reason: "timeout" });
    }
    if (cause === "ECONNREFUSED") {
      return failure({ error: "Verbindung abgelehnt", latencyMs, processRunning, reason: "refused" });
    }

    return failure({ error: cause ?? (error instanceof Error ? error.message : String(error)), latencyMs, processRunning, reason: "error" });
  }

  const latencyMs = Date.now() - started;
  const body = await readBody(response);
  const preview = body ? body.slice(0, BODY_PREVIEW_CHARS) : null;
  const details = await collectDetails(target, response, readCert);
  const statusOk = target.expect === "200" ? response.status === 200 : response.status >= 200 && response.status < 300;

  if (!statusOk) {
    return failure({ bodyPreview: preview, details, error: `Status ${response.status}`, latencyMs, processRunning, reason: "http_status", statusCode: response.status });
  }

  if (target.expect === "json" && !looksHealthy(body)) {
    return failure({
      bodyPreview: preview,
      details,
      error: "Antwort enthält kein status: ok",
      latencyMs,
      processRunning,
      reason: "unexpected_body",
      statusCode: response.status
    });
  }

  return success({ bodyPreview: preview, details, latencyMs, processRunning, statusCode: response.status });
}

async function readBody(response: Response) {
  try {
    return (await response.text()).slice(0, 4000);
  } catch {
    return "";
  }
}

/** Where a followed redirect ended, and when the certificate of an https address expires. Null when there is nothing to tell. */
async function collectDetails(target: HttpTarget, response: Response, readCert: CertReader): Promise<CheckDetails | null> {
  const details: CheckDetails = {};
  const url = new URL(target.url);

  if (response.redirected && response.url && response.url !== target.url) details.redirectedTo = response.url;

  if (url.protocol === "https:") {
    const expiresAt = await readCert(url.hostname.replace(/^\[|\]$/g, ""), url.port ? Number(url.port) : 443);
    if (expiresAt) details.certExpiresAt = expiresAt;
  }

  return Object.keys(details).length ? details : null;
}

function looksHealthy(body: string) {
  try {
    const parsed = JSON.parse(body) as { status?: unknown };
    return typeof parsed.status === "string" && HEALTHY_WORDS.includes(parsed.status.toLowerCase());
  } catch {
    return false;
  }
}
