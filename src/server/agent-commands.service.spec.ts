import { GatewayTimeoutException } from "@nestjs/common";
import { AgentCommandsService, COMMAND_TIMEOUT_MS, POLL_HOLD_MS } from "./agent-commands.service";

const target = { agentId: "a1", name: "Home" };
const result = { ok: true, slow: false, statusCode: 200, latencyMs: 12 };

describe("AgentCommandsService", () => {
  let service: AgentCommandsService;

  beforeEach(() => {
    jest.useFakeTimers();
    service = new AgentCommandsService();
  });

  afterEach(() => jest.useRealTimers());

  it("hands a queued command to the poll and resolves with the agent's answer", async () => {
    const answer = service.request(target, { type: "discover" });
    const [command] = await service.poll(target.agentId, new AbortController().signal);

    expect(command).toMatchObject({ type: "discover" });
    service.complete(target.agentId, command.id, result);

    await expect(answer).resolves.toEqual(result);
    await expect(service.poll(target.agentId, AbortSignal.abort())).resolves.toEqual([]);
  });

  it("wakes a waiting poll when a command arrives", async () => {
    const poll = service.poll(target.agentId, new AbortController().signal);
    const answer = service.request(target, { expect: "2xx", healthUrl: "http://localhost:1/h", kind: "http", options: null, target: "http://localhost:1/h", timeoutMs: 1000, type: "test" });
    const [command] = await poll;

    service.complete(target.agentId, command.id, result);
    await expect(answer).resolves.toEqual(result);
  });

  it("holds an empty poll for the full time, then answers with nothing", async () => {
    const poll = service.poll(target.agentId, new AbortController().signal);

    await jest.advanceTimersByTimeAsync(POLL_HOLD_MS);

    await expect(poll).resolves.toEqual([]);
  });

  it("ends the poll when the agent hangs up", async () => {
    const controller = new AbortController();
    const poll = service.poll(target.agentId, controller.signal);

    controller.abort();

    await expect(poll).resolves.toEqual([]);
  });

  it("answers 504 with the server name when the agent stays silent, and drops the command", async () => {
    const answer = service.request(target, { type: "discover" });
    const failure = expect(answer).rejects.toThrow(new GatewayTimeoutException("Der Agent auf Home hat nicht geantwortet"));

    await jest.advanceTimersByTimeAsync(COMMAND_TIMEOUT_MS);

    await failure;
    await expect(service.poll(target.agentId, AbortSignal.abort())).resolves.toEqual([]);
  });

  it("ignores an answer from another agent", async () => {
    const answer = service.request(target, { type: "discover" });
    const [command] = await service.poll(target.agentId, new AbortController().signal);
    const settled = jest.fn();
    void answer.then(settled, settled);

    service.complete("other", command.id, result);
    await Promise.resolve();

    expect(settled).not.toHaveBeenCalled();
    service.complete(target.agentId, command.id, null);
    await expect(answer).resolves.toBeNull();
  });

  it("keeps the queues of two agents apart", async () => {
    const answer = service.request(target, { type: "discover" });
    answer.catch(() => undefined);

    await expect(service.poll("a2", AbortSignal.abort())).resolves.toEqual([]);
    await expect(service.poll(target.agentId, new AbortController().signal)).resolves.toHaveLength(1);
  });
});
