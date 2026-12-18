import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { WebSocket } from "ws";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

/** The overview with the new server is held back up to the 5 second push window, longer than the default test timeout. */
const LIVE_TEST_TIMEOUT_MS = 30_000;
/** How long `next` waits for a message. Well over the push window, so a slow CI machine does not end it early. */
const MESSAGE_WAIT_MS = 15_000;
const POLL_MS = 100;

type LiveMessage = { type: string; [key: string]: unknown };

describe("Live socket (e2e)", () => {
  let app: INestApplication;
  let url: string;
  let user: TestUser;

  const http = () => request(app.getHttpServer());

  /** A socket plus the messages it received, so a test can wait for the one it expects. */
  function open() {
    const socket = new WebSocket(url);
    const received: LiveMessage[] = [];
    const waiting: (() => void)[] = [];

    socket.on("message", (data) => {
      received.push(JSON.parse((data as Buffer).toString("utf8")) as LiveMessage);
      waiting.splice(0).forEach((wake) => wake());
    });

    const next = async (matches: (message: LiveMessage) => boolean): Promise<LiveMessage> => {
      for (let tries = 0; tries < MESSAGE_WAIT_MS / POLL_MS; tries += 1) {
        const found = received.find(matches);
        if (found) return found;
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          setTimeout(resolve, POLL_MS);
        });
      }
      throw new Error("message did not arrive");
    };
    const opened = new Promise<void>((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    });
    const closed = new Promise<number>((resolve) => socket.once("close", (code) => resolve(code)));

    return { closed, next, opened, socket };
  }

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0, "127.0.0.1");
    url = `${(await app.getUrl()).replace("http", "ws")}/api/live`;
    user = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it("pushes the steps of a connect command to the user that owns it, and only to that user", async () => {
    const other = await registerUser(app);
    const mine = open();
    const theirs = open();
    await Promise.all([mine.opened, theirs.opened]);
    mine.socket.send(JSON.stringify({ token: user.accessToken, type: "auth" }));
    theirs.socket.send(JSON.stringify({ token: other.accessToken, type: "auth" }));
    await mine.next((message) => message.type === "ready");
    await theirs.next((message) => message.type === "ready");

    const { code, connectId } = (await http().post("/api/server/connect").set(bearer(user)).send({ address: "203.0.113.7", name: "live" }).expect(201)).body as { code: string; connectId: string };
    await http().get(`/api/agent/i/${code.replace("-", "")}`).expect(200);
    const enrolled = (await http().post("/api/agent/enroll").send({ code, hints: {}, info: { hostname: "live" }, machineId: "live-machine-id" }).expect(200)).body as { token: string };

    expect(await mine.next((message) => message.stage === "started")).toMatchObject({ connectId, type: "connect.progress" });
    expect(await mine.next((message) => message.stage === "enrolled")).toMatchObject({ connectId, server: { name: "live" } });

    await http()
      .post("/api/agent/report")
      .set("Authorization", `Bearer ${enrolled.token}`)
      .send({ checks: [], info: { cpuCount: 2, hostname: "live" }, stats: { cpu: 5 }, version: "1.0.0" })
      .expect(200);

    expect(await mine.next((message) => message.stage === "reporting")).toMatchObject({ connectId });
    // Creating the command already pushed an overview without the server, so wait for the one that has it. The change
    // after the enroll is held back until the 5 second window of that first push is over.
    const hasServer = (message: LiveMessage) => message.type === "server.overview" && ((message.overview as { servers: unknown[] }).servers.length ?? 0) > 0;
    const overview = await mine.next(hasServer);
    expect(overview).toMatchObject({ overview: { servers: [expect.objectContaining({ name: "live" })] } });
    expect(overview.overview).toHaveProperty("pending", []);

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(theirs.socket.readyState).toBe(WebSocket.OPEN);
    mine.socket.close();
    theirs.socket.close();
  }, LIVE_TEST_TIMEOUT_MS);

  it("closes a socket with a bad token or a wrong first message", async () => {
    const bad = open();
    await bad.opened;
    bad.socket.send(JSON.stringify({ token: "not-a-token", type: "auth" }));
    expect(await bad.closed).toBe(4401);

    const wrong = open();
    await wrong.opened;
    wrong.socket.send("hello");
    expect(await wrong.closed).toBe(4401);
  });
});
