import { pingMinecraft } from "./check-minecraft";
import { listRunningContainers } from "./discovery-containers";
import { probePath, probePort } from "./discovery-probe";
import { scanServices } from "./discovery";
import { findProcessesForInodes, listListeningSockets } from "./proc-net";

jest.mock("./proc-net");
jest.mock("./discovery-containers");
jest.mock("./discovery-probe", () => ({ PROBE_TIMEOUT_MS: 100, probePath: jest.fn(), probePort: jest.fn() }));
jest.mock("./check-minecraft");

const socket = (port: number) => ({ address: "0.0.0.0", inode: String(port), port });
const web = { bodyName: null, healthPath: "/health", isHttp: true, statusCode: 200 };
const notHttp = { bodyName: null, healthPath: null, isHttp: false, statusCode: null };

function given(ports: number[], containers: Awaited<ReturnType<typeof listRunningContainers>> = []) {
  jest.mocked(listListeningSockets).mockResolvedValue(ports.map(socket));
  jest.mocked(findProcessesForInodes).mockResolvedValue(new Map());
  jest.mocked(listRunningContainers).mockResolvedValue(containers);
}

describe("scanServices", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(probePort).mockResolvedValue(notHttp);
    jest.mocked(pingMinecraft).mockResolvedValue({ error: "x", latencyMs: 1, ok: false, reason: "not_minecraft" });
  });

  it("finds web addresses, Minecraft servers and databases and leaves out the rest", async () => {
    given([22, 4100, 5432, 25565, 9999]);
    jest.mocked(probePort).mockImplementation((port) => Promise.resolve(port === 4100 ? web : notHttp));
    jest.mocked(pingMinecraft).mockImplementation(({ port }) =>
      Promise.resolve(
        port === 25565
          ? { latencyMs: 12, ok: true, status: { motd: "My Server", players: { max: 20, online: 2, sample: ["Alex"] }, version: "Paper 1.20" } }
          : { error: "x", latencyMs: 1, ok: false, reason: "not_minecraft" }
      )
    );

    const found = await scanServices(undefined);

    expect(found.map((service) => [service.port, service.kind, service.suggestedTarget])).toEqual([
      [4100, "http", "http://127.0.0.1:4100/health"],
      [5432, "tcp", "127.0.0.1:5432"],
      [25565, "minecraft", "127.0.0.1:25565"]
    ]);
    expect(found[1]).toMatchObject({ name: "Postgres", nameSource: "package" });
    expect(found[2]).toMatchObject({ details: { players: { online: 2 }, version: "Paper 1.20" }, name: "My Server" });
  });

  it("never probes a database port with HTTP or a Minecraft ping", async () => {
    given([6379]);

    await scanServices(undefined);

    expect(probePort).not.toHaveBeenCalled();
    expect(pingMinecraft).not.toHaveBeenCalled();
  });

  it("offers a running container only when none of its ports is found anyway", async () => {
    given(
      [8080, 25565],
      [
        { image: "web", labels: {}, name: "web", ports: [8080] },
        { image: "mc", labels: {}, name: "mc", ports: [25565] },
        { image: "worker", labels: { "ownmanagement.name": "Queue Worker" }, name: "worker", ports: [] }
      ]
    );
    jest.mocked(probePort).mockImplementation((port) => Promise.resolve(port === 8080 ? web : notHttp));
    jest.mocked(probePath).mockResolvedValue(web);
    jest.mocked(pingMinecraft).mockResolvedValue({ latencyMs: 5, ok: true, status: { motd: null, players: { max: 20, online: 0, sample: [] }, version: null } });

    const found = await scanServices(undefined);

    expect(found.map((service) => [service.key, service.kind])).toEqual([
      ["docker:web", "http"],
      ["port:25565", "minecraft"],
      ["docker:worker", "docker"]
    ]);
    expect(found[2]).toMatchObject({ name: "Queue Worker", port: null, suggestedTarget: "worker", via: "docker" });
    expect(found[1].name).toBe("Minecraft");
  });
});
