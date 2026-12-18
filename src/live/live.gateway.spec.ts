import { EventEmitter } from "node:events";
import type { WebSocket } from "ws";
import { AuthService } from "../auth/auth.service";
import { LiveHubService } from "./live-hub.service";
import { CLOSE_UNAUTHORIZED } from "./live-protocol";
import { LiveGateway } from "./live.gateway";

class FakeSocket extends EventEmitter {
  readyState = 1;
  readonly sent: string[] = [];
  close = jest.fn();
  ping = jest.fn();
  terminate = jest.fn();

  send(data: string) {
    this.sent.push(data);
  }
}

function build(verify: (token: string) => Promise<{ id: string }>) {
  const hub = new LiveHubService();
  const gateway = new LiveGateway({ verifyAccessToken: jest.fn(verify) } as unknown as AuthService, hub);
  const socket = new FakeSocket();
  gateway.handleConnection(socket as unknown as WebSocket);

  return { gateway, hub, socket };
}

const authMessage = (token: string) => Buffer.from(JSON.stringify({ token, type: "auth" }));
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe("LiveGateway", () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("registers the socket for the user of a valid token and says it is ready", async () => {
    const { hub, socket } = build(() => Promise.resolve({ id: "u1" }));

    socket.emit("message", authMessage("good"));
    await settle();

    expect(hub.hasSockets("u1")).toBe(true);
    expect(socket.sent).toEqual(['{"type":"ready"}']);
    expect(socket.close).not.toHaveBeenCalled();
  });

  it("closes a socket with a bad token and never registers it", async () => {
    const { hub, socket } = build(() => Promise.reject(new Error("bad")));

    socket.emit("message", authMessage("bad"));
    await settle();

    expect(socket.close).toHaveBeenCalledWith(CLOSE_UNAUTHORIZED, "unauthorized");
    expect(hub.hasSockets("u1")).toBe(false);
  });

  it("closes a socket whose first message is not an auth message", async () => {
    const { socket } = build(() => Promise.resolve({ id: "u1" }));

    socket.emit("message", Buffer.from('{"type":"hello"}'));
    await settle();

    expect(socket.close).toHaveBeenCalledWith(CLOSE_UNAUTHORIZED, "unauthorized");
  });

  it("closes a socket that stays silent for five seconds", () => {
    const { socket } = build(() => Promise.resolve({ id: "u1" }));

    jest.advanceTimersByTime(4999);
    expect(socket.close).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(socket.close).toHaveBeenCalledWith(CLOSE_UNAUTHORIZED, "auth timeout");
  });

  it("forgets the socket when it disconnects", async () => {
    const { gateway, hub, socket } = build(() => Promise.resolve({ id: "u1" }));
    socket.emit("message", authMessage("good"));
    await settle();

    gateway.handleDisconnect(socket as unknown as WebSocket);

    expect(hub.hasSockets("u1")).toBe(false);
  });

  it("pings every 30 seconds and drops a socket that did not answer the last ping", () => {
    const { gateway, socket } = build(() => Promise.resolve({ id: "u1" }));
    gateway.onModuleInit();

    jest.advanceTimersByTime(30_000);
    expect(socket.ping).toHaveBeenCalledTimes(1);

    socket.emit("pong");
    jest.advanceTimersByTime(30_000);
    expect(socket.ping).toHaveBeenCalledTimes(2);
    expect(socket.terminate).not.toHaveBeenCalled();

    jest.advanceTimersByTime(30_000);
    expect(socket.terminate).toHaveBeenCalledTimes(1);

    gateway.onModuleDestroy();
  });
});
