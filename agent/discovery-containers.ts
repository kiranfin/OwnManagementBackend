import { listContainers } from "./docker-client";
import { readContainerFiles } from "./docker-files";

export type RunningContainer = {
  name: string;
  image: string | null;
  labels: Record<string, string>;
  /** Published TCP ports on the host. */
  ports: number[];
};

/** Running containers from the Docker API when the agent can reach it, otherwise from Docker's own files. Empty without Docker. */
export async function listRunningContainers(dockerHost: string | undefined): Promise<RunningContainer[]> {
  const fromApi = await listContainers(dockerHost);

  if (fromApi) {
    return fromApi
      .filter((container) => container.State === "running")
      .map((container) => ({
        image: container.Image,
        labels: container.Labels ?? {},
        name: (container.Names[0] ?? container.Id.slice(0, 12)).replace(/^\//, ""),
        ports: container.Ports.flatMap((entry) => (entry.Type === "tcp" && entry.PublicPort ? [entry.PublicPort] : []))
      }));
  }

  const fromFiles = await readContainerFiles();

  return (fromFiles ?? [])
    .filter((container) => container.running && !container.restarting && !container.paused)
    .map((container) => ({ image: container.image, labels: container.labels, name: container.name, ports: container.publishedPorts }));
}
