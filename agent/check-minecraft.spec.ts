import { createServer, Server } from "node:net";
import { AddressInfo } from "node:net";
import { checkMinecraft, pingMinecraft } from "./check-minecraft";
import { encodeVarInt } from "./minecraft-protocol";

const STATUS = JSON.stringify({ description: "Test §aServer", players: { max: 20, online: 2, sample: [{ id: "1", name: "Alex" }] }, version: { name: "Paper 1.20", protocol: 765 } });

function statusAnswer(json: string) {
  const text = Buffer.from(json);
  const body = Buffer.concat([encodeVarInt(0), encodeVarInt(text.length), text]);
  return Buffer.concat([encodeVarInt(body.length), body]);
}

let server: Server | null = null;

/** A fake server that answers every connection with `reply` (when given) once it received the request. */
async function listen(reply: Buffer | null): Promise<string> {
  server = createServer((socket) => {
    socket.on("error", () => undefined);
    socket.on("data", () => {
      if (reply) socket.write(reply);
    });
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  return `127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("checkMinecraft", () => {
  afterEach(async () => {
    const closing = server;
    server = null;
    await new Promise<void>((resolve) => (closing ? closing.close(() => resolve()) : resolve()));
  });

  it("reads players, version and motd from a Server List Ping", async () => {
    const target = await listen(statusAnswer(STATUS));

    const result = await checkMinecraft(target, 2000, null);

    expect(result).toMatchObject({ ok: true, reason: null });
    expect(result.latencyMs).not.toBeNull();
    expect(result.details).toEqual({ motd: "Test Server", players: { max: 20, online: 2, sample: ["Alex"] }, version: "Paper 1.20" });
  });

  it("handles an answer that arrives in pieces", async () => {
    const answer = statusAnswer(STATUS);
    server = createServer((socket) => {
      socket.on("error", () => undefined);
      socket.once("data", () => {
        socket.write(answer.subarray(0, 5));
        setTimeout(() => socket.write(answer.subarray(5)), 30);
      });
    });
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;

    await expect(checkMinecraft(`127.0.0.1:${port}`, 2000, null)).resolves.toMatchObject({ ok: true });
  });

  it("answers not_minecraft for a server that speaks something else", async () => {
    const target = await listen(Buffer.from("HTTP/1.1 400 Bad Request\r\n\r\n"));

    await expect(checkMinecraft(target, 2000, null)).resolves.toMatchObject({ ok: false, reason: "not_minecraft" });
  });

  it("times out on a server that never answers", async () => {
    const target = await listen(null);

    await expect(checkMinecraft(target, 200, null)).resolves.toMatchObject({ ok: false, reason: "timeout" });
  });

  it("reports a refused connection, a bad address and a port nobody listens on", async () => {
    const target = await listen(null);
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = null;

    await expect(checkMinecraft(target, 1000, null)).resolves.toMatchObject({ ok: false, reason: "refused" });
    await expect(checkMinecraft("not an address", 1000, null)).resolves.toMatchObject({ ok: false, reason: "error" });
    await expect(checkMinecraft("127.0.0.1:25565", 1000, false)).resolves.toMatchObject({ processRunning: false, reason: "process_missing" });
  });
});

describe("pingMinecraft", () => {
  it("never throws for an unreachable port", async () => {
    await expect(pingMinecraft({ host: "127.0.0.1", port: 1 }, 500)).resolves.toMatchObject({ ok: false });
  });
});
