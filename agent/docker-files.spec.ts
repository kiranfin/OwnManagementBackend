import { parseContainer } from "./docker-files";
import { evaluateContainer } from "./check-docker";

/** A shortened `config.v2.json` of a running Minecraft container. */
const CONFIG = {
  Config: { Image: "itzg/minecraft-server", Labels: { "ownmanagement.name": "Minecraft" } },
  ID: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  Name: "/mc",
  NetworkSettings: { Ports: { "19132/udp": [{ HostPort: "19132" }], "25565/tcp": [{ HostIp: "0.0.0.0", HostPort: "25565" }], "25575/tcp": null } },
  RestartCount: 1,
  State: { Health: { Status: "healthy" }, Paused: false, Restarting: false, Running: true, StartedAt: "2026-12-17T10:00:00.123456789Z" }
};

describe("parseContainer", () => {
  it("reads name, state, start, restarts, image, labels and the published tcp ports", () => {
    expect(parseContainer(CONFIG)).toEqual({
      health: "healthy",
      id: CONFIG.ID,
      image: "itzg/minecraft-server",
      labels: { "ownmanagement.name": "Minecraft" },
      name: "mc",
      paused: false,
      publishedPorts: [25565],
      restartCount: 1,
      restarting: false,
      running: true,
      startedAt: "2026-12-17T10:00:00.123Z"
    });
  });

  it("reads the Docker API spelling of the id and ignores the start time of a container that never ran", () => {
    const parsed = parseContainer({ Id: "abc", Name: "/web", State: { Running: false, StartedAt: "0001-01-01T00:00:00Z" } });

    expect(parsed).toMatchObject({ id: "abc", running: false, startedAt: null, restartCount: 0, health: null });
  });

  it("returns null for something that is no container", () => {
    expect(parseContainer({ hello: "world" })).toBeNull();
    expect(parseContainer(null)).toBeNull();
  });
});

describe("evaluateContainer", () => {
  const running = parseContainer(CONFIG);
  if (!running) throw new Error("fixture is broken");

  it("is ok for a running container and tells restarts, memory and start", () => {
    const result = evaluateContainer(running, 5000);

    expect(result).toMatchObject({ ok: true, reason: null });
    expect(result.details).toEqual({ activeSince: "2026-12-17T10:00:00.123Z", memoryBytes: 5000, restarts: 1 });
  });

  it("fails for a stopped, restarting, paused or unhealthy container", () => {
    expect(evaluateContainer({ ...running, running: false })).toMatchObject({ error: "Container ist gestoppt", reason: "container_stopped" });
    expect(evaluateContainer({ ...running, restarting: true })).toMatchObject({ reason: "container_stopped" });
    expect(evaluateContainer({ ...running, paused: true })).toMatchObject({ error: "Container ist angehalten" });
    expect(evaluateContainer({ ...running, health: "unhealthy" })).toMatchObject({ ok: false, reason: "error" });
  });
});
