import { checkDocker } from "./check-docker";
import { runHttpCheck } from "./check-http";
import { checkMinecraft, MINECRAFT_PORT } from "./check-minecraft";
import { failure } from "./check-result";
import { checkSystemd } from "./check-systemd";
import { checkTcp } from "./check-tcp";
import { parseHostPort } from "./host-port";
import { isLocalHost, listeningPorts } from "./proc-net";
import { AgentService, CheckKind, CheckReport, CheckRequest, HealthCheckResult } from "./types";

export type CheckContext = {
  /** Docker socket or socket proxy address, see `docker-client.ts`. */
  dockerHost?: string;
  /** Listening ports, read once for many checks. Undefined means read them now, null means unknown (not Linux). */
  ports?: Set<number> | null;
};

/**
 * One check of any kind. Never throws, failures end up in the result. Backends before 0.14.0 send only `healthUrl`,
 * which is a web address.
 */
export async function runCheck(request: CheckRequest, context: CheckContext = {}): Promise<HealthCheckResult> {
  const kind: CheckKind = request.kind ?? "http";
  const target = request.target ?? request.healthUrl;

  switch (kind) {
    case "http":
      return runHttpCheck({ expect: request.expect, options: request.options ?? null, timeoutMs: request.timeoutMs, url: target }, context.ports);
    case "minecraft":
      return checkMinecraft(target, request.timeoutMs, await isListeningLocally(target, MINECRAFT_PORT, context));
    case "tcp":
      return checkTcp(target, request.timeoutMs, await isListeningLocally(target, null, context));
    case "systemd":
      return checkSystemd(target, request.timeoutMs);
    case "docker":
      return checkDocker(target, context.dockerHost);
    default:
      return failure({ error: `Unbekannte Art ${String(kind)}`, reason: "error" });
  }
}

/** For a `host:port` on this machine: is anything listening there. Null for other hosts and when /proc can not tell. */
async function isListeningLocally(target: string, defaultPort: number | null, context: CheckContext): Promise<boolean | null> {
  const address = parseHostPort(target, defaultPort);
  if (!address || !isLocalHost(address.host)) return null;

  const ports = context.ports === undefined ? await listeningPorts() : context.ports;
  return ports ? ports.has(address.port) : null;
}

/** Checks all services at once. /proc is read only once, so many services do not mean many reads. */
export async function runChecks(services: AgentService[], dockerHost?: string, now = () => new Date()): Promise<CheckReport[]> {
  if (!services.length) return [];

  const ports = await listeningPorts();

  return Promise.all(
    services.map(async (service) => {
      const checkedAt = now().toISOString();
      // The preview is only for tests from the add sheet, the backend does not store it for scheduled checks.
      const { bodyPreview: _preview, ...result } = await runCheck(service, { dockerHost, ports });
      return { ...result, checkedAt, serviceId: service.id };
    })
  );
}
