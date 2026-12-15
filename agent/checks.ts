import { runHealthCheck } from "./health-check";
import { listeningPorts } from "./proc-net";
import { AgentService, CheckReport } from "./types";

/** Checks all services at once. /proc is read only once, so many services do not mean many reads. */
export async function runChecks(services: AgentService[], now = () => new Date()): Promise<CheckReport[]> {
  if (!services.length) return [];

  const ports = await listeningPorts();

  return Promise.all(
    services.map(async (service) => {
      const checkedAt = now().toISOString();
      // The preview is only for tests from the add sheet, the backend does not store it for scheduled checks.
      const { bodyPreview: _preview, ...result } = await runHealthCheck(service, ports);
      return { ...result, checkedAt, serviceId: service.id };
    })
  );
}
