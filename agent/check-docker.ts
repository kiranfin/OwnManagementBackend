import { failure, success } from "./check-result";
import { inspectContainer } from "./docker-client";
import { ContainerState, parseContainer, readContainerFiles, readContainerMemory } from "./docker-files";
import { CheckDetails, HealthCheckResult } from "./types";

const CONTAINER_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const MIN_ID_PREFIX = 4;

/** What the state of a container means for the check. */
export function evaluateContainer(container: ContainerState, memoryBytes?: number): HealthCheckResult {
  const details: CheckDetails = { restarts: container.restartCount };
  if (memoryBytes !== undefined && container.running) details.memoryBytes = memoryBytes;
  if (container.startedAt && container.running) details.activeSince = container.startedAt;

  if (container.restarting) return failure({ details, error: "Container startet ständig neu", reason: "container_stopped" });
  if (container.paused) return failure({ details, error: "Container ist angehalten", reason: "container_stopped" });
  if (!container.running) return failure({ details, error: "Container ist gestoppt", reason: "container_stopped" });
  if (container.health === "unhealthy") return failure({ details, error: "Container meldet unhealthy", reason: "error" });

  return success({ details, latencyMs: null });
}

/**
 * The check of the Dienst kind for a Docker container. Two sources, the first that works wins: the Docker API when the
 * agent can reach it (socket proxy or a socket it may open), otherwise Docker's own files. Neither needs more rights.
 */
export async function checkDocker(target: string, dockerHost: string | undefined): Promise<HealthCheckResult> {
  const name = target.trim();
  if (!CONTAINER_NAME.test(name)) return failure({ error: "Ungültiger Container Name", reason: "error" });

  const fromApi = await inspectContainer(dockerHost, name);
  if (fromApi === "missing") return missing();

  if (fromApi) {
    const container = parseContainer(fromApi);
    if (container) return evaluateContainer(container, await readContainerMemory(container.id));
  }

  const containers = await readContainerFiles();
  if (!containers) {
    return failure({
      error: "Docker lässt sich nicht lesen: weder die Docker API noch der Docker Ordner sind für den Agenten erreichbar",
      reason: "docker_unreadable"
    });
  }

  const container = containers.find((entry) => entry.name === name || (name.length >= MIN_ID_PREFIX && entry.id.startsWith(name)));
  return container ? evaluateContainer(container, await readContainerMemory(container.id)) : missing();
}

function missing() {
  return failure({ error: "Container nicht gefunden", reason: "container_missing" });
}
