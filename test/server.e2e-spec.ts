import { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { PrismaService } from "../src/prisma/prisma.service";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

const agentReport = (stats: object) => ({ checks: [], info: { cpuCount: 4, hostname: "e2e-host", os: "Debian" }, stats, version: "1.0.0" });

type ConnectCommand = { connectId: string; code: string; command: string; expiresAt: string };
type Enrolled = { serverId: string; name: string; token: string };
type ServerEntry = { id: string; name: string; short: string; color: string; provider: string | null; address: string | null; agent: { state: string } };

describe("Server module (e2e)", () => {
  let app: INestApplication;
  let user: TestUser;

  const http = () => request(app.getHttpServer());

  const connectCode = async (owner: TestUser, body: object = {}) => (await http().post("/api/server/connect").set(bearer(owner)).send(body).expect(201)).body as ConnectCommand;

  const enrollWith = (code: string, machineId: string, hostname: string, hints: object = {}) =>
    http().post("/api/agent/enroll").send({ code, hints, info: { hostname }, machineId });

  /** What the install script does on a machine: a fresh command, traded for a token. */
  const connectServer = async (owner: TestUser, hostname: string, machineId: string = randomUUID(), hints: object = {}) => {
    const { code } = await connectCode(owner);
    return (await enrollWith(code, machineId, hostname, hints).expect(200)).body as Enrolled;
  };

  const servers = async (owner: TestUser) => ((await http().get("/api/server/overview").set(bearer(owner)).expect(200)).body as { servers: ServerEntry[] }).servers;

  beforeAll(async () => {
    app = await createTestApp();
    user = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it("keeps the agent routes closed without a valid token", async () => {
    await request(app.getHttpServer()).post("/api/agent/report").send(agentReport({})).expect(401);
    await request(app.getHttpServer()).post("/api/agent/report").set("Authorization", "Bearer wrong").send(agentReport({})).expect(401);
    await request(app.getHttpServer()).get("/api/agent/commands").set("Authorization", "Bearer wrong").expect(401);
    await request(app.getHttpServer()).get("/api/server/overview").expect(401);
  });

  it("gives every account its own empty server module", async () => {
    const fresh = await registerUser(app);
    const overview = await request(app.getHttpServer()).get("/api/server/overview").set(bearer(fresh)).expect(200);

    expect(overview.body).toMatchObject({ servers: [], services: [], summary: { total: 0 } });
  });

  it("connects a server with one command, takes the agent's report and shows the live values in the overview", async () => {
    const { code, command, expiresAt } = await connectCode(user);

    expect(code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(command).toBe(`curl -fsSL https://om.e2e.test/api/agent/i/${code.replace("-", "")} | sudo bash`);
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now() + 59 * 60 * 1000);

    const script = await http().get(`/api/agent/i/${code.replace("-", "").toLowerCase()}`).expect(200);
    expect(script.headers["content-type"]).toContain("text/x-shellscript");
    expect(script.text).toContain("https://om.e2e.test");
    expect(script.text).toContain(`OM_CODE="${code.replace("-", "")}"`);
    expect(script.text).not.toContain("__OM_URL__");
    expect(script.text).not.toContain("__OM_CODE__");

    const { name, serverId, token: agentToken } = (
      await enrollWith(code, "machine-raspberry", "raspberry.local", { address: "192.168.1.5", model: "Raspberry Pi 4 Model B Rev 1.4", vendor: null }).expect(200)
    ).body as Enrolled;
    const server = (await servers(user)).find((entry) => entry.id === serverId);

    expect(agentToken).toHaveLength(43);
    expect(name).toBe("raspberry");
    expect(server).toMatchObject({ address: "192.168.1.5", agent: { state: "waiting" }, color: "blue", name: "raspberry", provider: "Raspberry Pi", short: "RA" });

    const answer = await request(app.getHttpServer())
      .post("/api/agent/report")
      .set("Authorization", `Bearer ${agentToken}`)
      .send(agentReport({ cpu: 12.5, disk: { freeBytes: 40, totalBytes: 100 }, load: 0.4, memory: { availableBytes: 25, totalBytes: 100 }, net: { rxBytes: 10, txBytes: 5 } }))
      .expect(200);

    expect(answer.body).toMatchObject({ checkEverySeconds: 60, services: [] });

    const overview = await request(app.getHttpServer()).get("/api/server/overview").set(bearer(user)).expect(200);
    const view = (overview.body as { servers: { id: string; live: object; agent: { state: string; version: string }; info: { hostname: string } }[]; days: unknown[] }).servers.find(
      (entry) => entry.id === serverId
    );

    expect(view).toMatchObject({
      agent: { state: "online", version: "1.0.0" },
      info: { hostname: "e2e-host" },
      live: { cpu: 12.5, diskUsed: 60, load: 0.4, memUsed: 75 }
    });
    expect((overview.body as { days: unknown[] }).days).toHaveLength(30);

    const metrics = await request(app.getHttpServer()).get(`/api/server/servers/${serverId}/metrics?range=1h`).set(bearer(user)).expect(200);
    expect(metrics.body).toMatchObject({ range: "1h", stepSeconds: 60 });
    expect((metrics.body as { series: { key: string; points: unknown[] }[] }).series.find((series) => series.key === "cpu")?.points).toHaveLength(1);
  });

  it("monitors a backend on the server and replaces the agent when the server is connected again", async () => {
    const machineId = randomUUID();
    const { serverId: server, token: agentToken } = await connectServer(user, "second", machineId);

    const service = await request(app.getHttpServer())
      .post("/api/server/services")
      .set(bearer(user))
      .send({ healthUrl: "http://localhost:4100/health", name: "TT Tracker", serverId: server })
      .expect(201);
    const serviceId = (service.body as { id: string; serverId: string; status: string }).id;

    expect(service.body).toMatchObject({ serverId: server, status: "unknown" });

    const answer = await request(app.getHttpServer())
      .post("/api/agent/report")
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ ...agentReport({}), checks: [{ checkedAt: new Date().toISOString(), ok: true, serviceId, slow: false, statusCode: 200, latencyMs: 20 }] })
      .expect(200);

    expect((answer.body as { services: { id: string }[] }).services.map((entry) => entry.id)).toEqual([serviceId]);

    const listed = await request(app.getHttpServer()).get("/api/server/services").set(bearer(user)).expect(200);
    expect((listed.body as { id: string; status: string }[]).find((entry) => entry.id === serviceId)?.status).toBe("online");

    const { code } = await connectCode(user, { serverId: server });
    const again = (await enrollWith(code, machineId, "second").expect(200)).body as Enrolled;

    expect(again.serverId).toBe(server);
    expect(again.token).not.toBe(agentToken);
    await request(app.getHttpServer()).post("/api/agent/report").set("Authorization", `Bearer ${agentToken}`).send(agentReport({})).expect(401);
    await request(app.getHttpServer()).post("/api/agent/report").set("Authorization", `Bearer ${again.token}`).send(agentReport({})).expect(200);
  });

  it("keeps several servers of one user in the order the user chose", async () => {
    const owner = await registerUser(app);
    const first = (await connectServer(owner, "one")).serverId;
    const second = (await connectServer(owner, "two")).serverId;
    const third = (await connectServer(owner, "three")).serverId;

    await request(app.getHttpServer()).put("/api/server/servers/order").set(bearer(owner)).send({ ids: [third, first, second] }).expect(200);

    const overview = await request(app.getHttpServer()).get("/api/server/overview").set(bearer(owner)).expect(200);
    expect((overview.body as { servers: { id: string }[] }).servers.map((entry) => entry.id)).toEqual([third, first, second]);
  });

  it("keeps the servers, backends and history of one account away from another", async () => {
    const owner = await registerUser(app);
    const other = await registerUser(app);
    const { serverId } = await connectServer(owner, "Private");
    const server = { id: serverId };
    const service = await request(app.getHttpServer())
      .post("/api/server/services")
      .set(bearer(owner))
      .send({ healthUrl: "http://localhost:4200/health", name: "Private API", serverId: server.id })
      .expect(201);
    const serviceId = (service.body as { id: string }).id;

    const overview = await request(app.getHttpServer()).get("/api/server/overview").set(bearer(other)).expect(200);
    expect(overview.body).toMatchObject({ lastIncidentAt: null, servers: [], services: [] });
    expect((await request(app.getHttpServer()).get("/api/server/services").set(bearer(other)).expect(200)).body).toEqual([]);

    await request(app.getHttpServer()).get(`/api/server/servers/${server.id}/metrics?range=1h`).set(bearer(other)).expect(404);
    await request(app.getHttpServer()).get(`/api/server/servers/${server.id}/discovered`).set(bearer(other)).expect(404);
    await request(app.getHttpServer()).patch(`/api/server/servers/${server.id}`).set(bearer(other)).send({ name: "Mine now" }).expect(404);
    await request(app.getHttpServer()).delete(`/api/server/servers/${server.id}`).set(bearer(other)).expect(404);
    await request(app.getHttpServer()).put("/api/server/servers/order").set(bearer(other)).send({ ids: [server.id] }).expect(400);
    await request(app.getHttpServer()).post("/api/server/services").set(bearer(other)).send({ healthUrl: "http://localhost:1/x", name: "Planted", serverId: server.id }).expect(404);
    await request(app.getHttpServer()).post("/api/server/services/test").set(bearer(other)).send({ healthUrl: "http://localhost:1/x", serverId: server.id }).expect(404);
    await request(app.getHttpServer()).patch(`/api/server/services/${serviceId}`).set(bearer(other)).send({ name: "Taken over" }).expect(404);
    await request(app.getHttpServer()).post(`/api/server/services/${serviceId}/check`).set(bearer(other)).expect(404);
    await request(app.getHttpServer()).delete(`/api/server/services/${serviceId}`).set(bearer(other)).expect(404);
    await request(app.getHttpServer()).post("/api/server/discovered/dismiss").set(bearer(other)).send({ key: `${server.id}:port:4200` }).expect(404);

    const own = await request(app.getHttpServer()).get("/api/server/overview").set(bearer(owner)).expect(200);
    expect((own.body as { servers: { id: string; name: string }[] }).servers).toEqual([expect.objectContaining({ id: server.id, name: "Private" })]);
  });

  it("reconnects the same machine instead of adding a second server", async () => {
    const owner = await registerUser(app);
    const machineId = randomUUID();
    const first = await connectServer(owner, "twice", machineId);
    const second = await connectServer(owner, "twice-renamed", machineId);

    expect(second.serverId).toBe(first.serverId);
    expect(second.name).toBe("twice");
    expect(await servers(owner)).toHaveLength(1);
    await request(app.getHttpServer()).post("/api/agent/report").set("Authorization", `Bearer ${first.token}`).send(agentReport({})).expect(401);
  });

  it("shows what a command connected and gives the next servers their own tag and color", async () => {
    const owner = await registerUser(app);
    const { code, connectId } = await connectCode(owner);

    expect(((await http().get(`/api/server/connect/${connectId}`).set(bearer(owner)).expect(200)).body as { servers: unknown[] }).servers).toEqual([]);

    const one = (await enrollWith(code, randomUUID(), "kiranfin").expect(200)).body as Enrolled;
    const two = (await enrollWith(code, randomUUID(), "kiran-two").expect(200)).body as Enrolled;
    const status = (await http().get(`/api/server/connect/${connectId}`).set(bearer(owner)).expect(200)).body as { servers: { id: string; name: string }[] };

    expect(status.servers).toEqual([
      { id: one.serverId, name: "kiranfin" },
      { id: two.serverId, name: "kiran-two" }
    ]);
    expect((await servers(owner)).map((entry) => [entry.short, entry.color])).toEqual([
      ["KI", "blue"],
      ["KIR", "teal"]
    ]);
  });

  it("refuses an expired command with 410 and a new command replaces the old one", async () => {
    const owner = await registerUser(app);
    const old = await connectCode(owner);
    const fresh = await connectCode(owner);

    await enrollWith(old.code, randomUUID(), "stale").expect(410);
    await http().get(`/api/server/connect/${old.connectId}`).set(bearer(owner)).expect(404);

    await app.get(PrismaService).serverConnectCode.update({ data: { expiresAt: new Date(Date.now() - 1000) }, where: { id: fresh.connectId } });
    const refused = await enrollWith(fresh.code, randomUUID(), "late").expect(410);

    expect((refused.body as { message: string }).message).toBe("Der Befehl ist abgelaufen, hol dir in der App einen neuen");
    expect(await servers(owner)).toEqual([]);
  });

  it("answers an unknown or expired code with a script that prints the reason", async () => {
    const script = await http().get("/api/agent/i/ZZZZZZZZ").expect(200);

    expect(script.text).toContain("exit 1");
    expect(script.text).toContain("ungültig oder abgelaufen");
    expect(script.text).not.toContain("om.e2e.test");
  });

  it("keeps commands away from other accounts", async () => {
    const owner = await registerUser(app);
    const other = await registerUser(app);
    const { serverId } = await connectServer(owner, "mine");
    const { connectId } = await connectCode(owner);

    await http().get(`/api/server/connect/${connectId}`).set(bearer(other)).expect(404);
    await http().post("/api/server/connect").set(bearer(other)).send({ serverId }).expect(404);
    await http().post("/api/server/connect").send({}).expect(401);
    expect(await servers(other)).toEqual([]);
  });

  it("removes a server with its backends", async () => {
    const { serverId } = await connectServer(user, "quiet");
    const server = { id: serverId };

    await request(app.getHttpServer()).delete(`/api/server/servers/${server.id}`).set(bearer(user)).expect(200);
    await request(app.getHttpServer()).get(`/api/server/servers/${server.id}/metrics?range=1h`).set(bearer(user)).expect(404);
  });
});
