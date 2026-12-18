import { AddressInfo, createServer, Server } from "node:net";
import { checkTcp } from "./check-tcp";

describe("checkTcp", () => {
  let server: Server | null = null;

  afterEach(async () => {
    const closing = server;
    server = null;
    await new Promise<void>((resolve) => (closing ? closing.close(() => resolve()) : resolve()));
  });

  it("succeeds when something accepts the connection and refuses when nothing does", async () => {
    server = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const target = `127.0.0.1:${(server.address() as AddressInfo).port}`;

    await expect(checkTcp(target, 1000, null)).resolves.toMatchObject({ ok: true, reason: null, slow: false });

    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = null;

    await expect(checkTcp(target, 1000, null)).resolves.toMatchObject({ ok: false, reason: "refused" });
  });

  it("needs a port and reports a missing local process without connecting", async () => {
    await expect(checkTcp("localhost", 1000, null)).resolves.toMatchObject({ ok: false, reason: "error" });
    await expect(checkTcp("127.0.0.1:5432", 1000, false)).resolves.toMatchObject({ processRunning: false, reason: "process_missing" });
  });
});
