import { GatewayTimeoutException } from "@nestjs/common";
import { AgentCommandsService, COMMAND_TIMEOUT_MS, POLL_HOLD_MS } from "./agent-commands.service";

const server = { id: "s1", name: "Home" };
const result = { ok: true, slow: false, statusCode: 200, latencyMs: 12 };

describe("AgentCommandsService", () => {
  let service: AgentCommandsService;

  beforeEach(() => {
    jest.useFakeTimers();
    service = new AgentCommandsService();
  });

  afterEach(() => jest.useRealTimers());

  it("hands a queued command to the poll and resolves with the agent's answer", async () => {
    const answer = service.request(server, { type: "discover" });
    const [command] = await service.poll(server.id, new AbortController().signal);

    expect(command).toMatchObject({ type: "discover" });
    service.complete(server.id, command.id, result);

    await expect(answer).resolves.toEqual(result);
    await expect(service.poll(server.id, AbortSignal.abort())).resolves.toEqual([]);
  });

  it("wakes a waiting poll when a command arrives", async () => {
    const poll = service.poll(server.id, new AbortController().signal);
    const answer = service.request(server, { expect: "2xx", healthUrl: "http://localhost:1/h", kind: "http", options: null, target: "http://localhost:1/h", timeoutMs: 1000, type: "test" });
    const [command] = await poll;

    service.complete(server.id, command.id, result);
    await expect(answer).resolves.toEqual(result);
  });

  it("holds an empty poll for the full time, then answers with nothing", async () => {
    const poll = service.poll(server.id, new AbortController().signal);

    await jest.advanceTimersByTimeAsync(POLL_HOLD_MS);

    await expect(poll).resolves.toEqual([]);
  });

  it("ends the poll when the agent hangs up", async () => {
    const controller = new AbortController();
    const poll = service.poll(server.id, controller.signal);

    controller.abort();

    await expect(poll).resolves.toEqual([]);
  });

  it("answers 504 with the server name when the agent stays silent, and drops the command", async () => {
    const answer = service.request(server, { type: "discover" });
    const failure = expect(answer).rejects.toThrow(new GatewayTimeoutException("Der Agent auf Home hat nicht geantwortet"));

    await jest.advanceTimersByTimeAsync(COMMAND_TIMEOUT_MS);

    await failure;
    await expect(service.poll(server.id, AbortSignal.abort())).resolves.toEqual([]);
  });

  it("ignores an answer from another server", async () => {
    const answer = service.request(server, { type: "discover" });
    const [command] = await service.poll(server.id, new AbortController().signal);
    const settled = jest.fn();
    void answer.then(settled, settled);

    service.complete("other", command.id, result);
    await Promise.resolve();

    expect(settled).not.toHaveBeenCalled();
    service.complete(server.id, command.id, null);
    await expect(answer).resolves.toBeNull();
  });
});
