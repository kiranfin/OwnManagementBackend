import { Agent } from "./agent";
import { AgentAnswer, AgentCommand, AgentReport, CheckReport, DiscoveredService } from "./types";
import { AGENT_VERSION } from "./version";

const answer: AgentAnswer = {
  checkEverySeconds: 60,
  discoverEverySeconds: 120,
  latestVersion: "1.0.0",
  services: [{ expect: "2xx", healthUrl: "http://localhost:4100/health", id: "svc", timeoutMs: 1000 }]
};

const info = { bootedAt: null, cpuCount: 2, diskTotal: 100, hostname: "home", kernel: "6.1", memTotal: 200, os: "Debian" };
const stats = { cpu: 5, disk: null, load: 0.1, memory: null, net: null };
const checkReport = (serviceId: string): CheckReport => ({
  checkedAt: "2026-12-16T12:00:00.000Z",
  details: null,
  error: null,
  latencyMs: 10,
  ok: true,
  processRunning: null,
  reason: null,
  serviceId,
  slow: false,
  statusCode: 200
});

function build(report: jest.Mock = jest.fn().mockResolvedValue(answer), pollCommands: jest.Mock = jest.fn()) {
  const log = jest.fn();
  const scanned: DiscoveredService[] = [{
      command: null,
      details: null,
      directory: null,
      healthPath: "/health",
      key: "port:4100",
      kind: "http",
      name: "tt",
      nameSource: "path",
      port: 4100,
      statusCode: 200,
      suggestedTarget: "http://127.0.0.1:4100/health",
      suggestedUrl: "http://127.0.0.1:4100/health",
      via: "process"
    }];
  const scan = jest.fn().mockResolvedValue(scanned);
  const check = jest.fn().mockResolvedValue([checkReport("svc")]);
  const agent = new Agent(
    { client: { pollCommands, report }, dockerHost: undefined, log },
    { check, readInfo: () => Promise.resolve(info), scan, stats: { read: () => Promise.resolve(stats) } }
  );

  return { agent, check, log, report, scan, scanned };
}

describe("Agent", () => {
  afterEach(() => jest.restoreAllMocks());

  it("reports version, host info and stats, and logs the first connection once", async () => {
    const { agent, log, report } = build();

    await expect(agent.reportOnce()).resolves.toBe(true);
    await agent.reportOnce();

    const sent = report.mock.calls[0][0] as AgentReport;
    expect(sent).toMatchObject({ checks: [], info, stats, version: AGENT_VERSION });
    expect(sent.discovered).toBeUndefined();
    expect(sent.results).toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain("Connected");
  });

  it("logs a failed report and sends the checks queued meanwhile with the next one", async () => {
    const report = jest.fn().mockRejectedValueOnce(new Error("POST /api/agent/report failed: ECONNREFUSED")).mockResolvedValue(answer);
    const { agent, log } = build(report);

    await agent.reportOnce();
    (agent as unknown as { queuedChecks: CheckReport[] }).queuedChecks.push(checkReport("svc"));

    await expect(agent.reportOnce()).resolves.toBe(true);
    expect((report.mock.calls[1][0] as AgentReport).checks).toHaveLength(1);
    expect(log).toHaveBeenCalledWith("POST /api/agent/report failed: ECONNREFUSED");
  });

  it("puts a batch back when the report fails and does not log the same problem twice", async () => {
    const report = jest.fn().mockRejectedValue(new Error("down"));
    const { agent, log } = build(report);
    const queue = (agent as unknown as { queuedChecks: CheckReport[] }).queuedChecks;
    queue.push(checkReport("svc"));

    await agent.reportOnce();
    await agent.reportOnce();

    expect((agent as unknown as { queuedChecks: CheckReport[] }).queuedChecks).toHaveLength(1);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("sends the scan of the start with a second report at once instead of waiting for the next interval", async () => {
    jest.useFakeTimers();
    const { agent, report, scanned } = build(undefined, jest.fn(() => new Promise(() => undefined)));

    void agent.start();
    await jest.advanceTimersByTimeAsync(1000);
    jest.useRealTimers();

    expect(report.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect((report.mock.calls[0][0] as AgentReport).discovered).toBeUndefined();
    expect((report.mock.calls[1][0] as AgentReport).discovered).toEqual(scanned);
  });

  it("answers a scan command with the list in the report and an empty result", async () => {
    const { agent, report, scanned } = build();
    const command: AgentCommand = { id: "c1", type: "discover" };

    await agent.handleCommand(command);
    await agent.reportOnce();

    const sent = report.mock.calls[0][0] as AgentReport;
    expect(sent.discovered).toEqual(scanned);
    expect(sent.results).toEqual([{ commandId: "c1", result: null }]);
  });

  it("answers a test command with the measured result, body preview included", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(new Response('{"status":"ok"}', { status: 200 }));
    const { agent, report } = build();

    await agent.handleCommand({ expect: "2xx", healthUrl: "http://om.example.com/health", id: "c2", timeoutMs: 1000, type: "test" });
    await agent.reportOnce();

    const [result] = (report.mock.calls[0][0] as AgentReport).results ?? [];
    expect(result).toMatchObject({ commandId: "c2", result: { bodyPreview: '{"status":"ok"}', ok: true, statusCode: 200 } });
  });
});
