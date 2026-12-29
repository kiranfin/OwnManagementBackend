import { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { PrismaService } from "../src/prisma/prisma.service";
import { IpRateLimit } from "../src/common/ip-rate-limit";
import { ServerModule } from "../src/server/server.module";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

const agentReport = (stats: object) => ({ checks: [], info: { cpuCount: 4, hostname: "e2e-host", os: "Debian" }, stats, version: "1.0.0" });

type ConnectCommand = { connectId: string; code: string; command: string; expiresAt: string };
type Enrolled = { serverId: string; name: string; token: string };
type ServerEntry = { id: string; name: string; short: string; color: string; provider: string | null; address: string | null; agent: { state: string; sharedWithOtherAccounts: boolean } };

describe("Server module (e2e)", () => {
  let app: INestApplication;
  let user: TestUser;

  const http = () => request(app.getHttpServer());

  const connectCode = async (owner: TestUser, body: object = { address: "203.0.113.7", name: "kiranfin" }) =>
    (await http().post("/api/server/connect").set(bearer(owner)).send(body).expect(201)).body as ConnectCommand;

  const enrollWith = (code: string, machineId: string, hostname: string, hints: object = {}, existingToken?: string) =>
    http().post("/api/agent/enroll").send({ code, existingToken, hints, info: { hostname }, machineId });

  /** What the user and the install script do: a command for the named server, traded for a token. */
  const connectServer = async (owner: TestUser, name: string, machineId: string = randomUUID(), hints: object = {}, existingToken?: string) => {
    const { code } = await connectCode(owner, { address: "203.0.113.7", name });
    return (await enrollWith(code, machineId, "ignored-hostname", hints, existingToken).expect(200)).body as Enrolled;
  };

  const servers = async (owner: TestUser) => ((await http().get("/api/server/overview").set(bearer(owner)).expect(200)).body as { servers: ServerEntry[] }).servers;

  beforeAll(async () => {
    app = await createTestApp();
    // Every request comes from loopback, so the per IP limit on the public agent routes would stop the tests that
    // enroll many servers. The limit itself has its own unit test.
    jest.spyOn(app.select(ServerModule).get(IpRateLimit, { strict: true }), "consume").mockImplementation(() => undefined);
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
    const { code, command, expiresAt } = await connectCode(user, { address: "192.168.1.5", name: "raspberry" });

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
      await enrollWith(code, "machine-raspberry", "raspberry.local", { model: "Raspberry Pi 4 Model B Rev 1.4", vendor: null }).expect(200)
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
      .send({ kind: "http", target: "http://localhost:4100/health", name: "TT Tracker", serverId: server })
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
      .send({ kind: "http", target: "http://localhost:4200/health", name: "Private API", serverId: server.id })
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
    await request(app.getHttpServer()).post("/api/server/services").set(bearer(other)).send({ kind: "http", target: "http://localhost:1/x", name: "Planted", serverId: server.id }).expect(404);
    await request(app.getHttpServer()).post("/api/server/services/test").set(bearer(other)).send({ kind: "http", target: "http://localhost:1/x", serverId: server.id }).expect(404);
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

  describe("one agent for several accounts", () => {
    const report = (token: string, body: object = agentReport({ cpu: 12 })) => http().post("/api/agent/report").set("Authorization", `Bearer ${token}`).send(body);
    const stateOf = async (owner: TestUser, id: string) => (await servers(owner)).find((entry) => entry.id === id)?.agent;

    it("links a second account that proves the token, reports for both and keeps their backends apart", async () => {
      const [a, b] = [await registerUser(app), await registerUser(app)];
      const machineId = randomUUID();
      const first = await connectServer(a, "Shared box", machineId);
      const second = await connectServer(b, "My view", machineId, {}, first.token);

      expect(second.serverId).not.toBe(first.serverId);
      expect(second.token).not.toBe(first.token);
      await report(first.token).expect(401);

      const service = await http().post("/api/server/services").set(bearer(b)).send({ kind: "http", name: "B only", serverId: second.serverId, target: "http://localhost:4300/health" }).expect(201);
      const serviceId = (service.body as { id: string }).id;

      const answer = await report(second.token, { ...agentReport({ cpu: 12 }), checks: [{ checkedAt: new Date().toISOString(), ok: true, serviceId, slow: false, statusCode: 200 }] }).expect(200);

      expect((answer.body as { services: { id: string }[] }).services.map((entry) => entry.id)).toEqual([serviceId]);
      expect(await stateOf(a, first.serverId)).toMatchObject({ sharedWithOtherAccounts: true, state: "online" });
      expect(await stateOf(b, second.serverId)).toMatchObject({ sharedWithOtherAccounts: true, state: "online" });
      expect((await http().get("/api/server/services").set(bearer(a)).expect(200)).body).toEqual([]);
      const own = (await http().get("/api/server/services").set(bearer(b)).expect(200)).body as { id: string; status: string }[];
      expect(own.map((entry) => [entry.id, entry.status])).toEqual([[serviceId, "online"]]);
    });

    it("never links by machine id alone", async () => {
      const [a, b] = [await registerUser(app), await registerUser(app)];
      const machineId = randomUUID();
      const first = await connectServer(a, "Mine", machineId);
      const stranger = await connectServer(b, "Stranger", machineId);

      expect(stranger.token).not.toBe(first.token);
      await report(first.token).expect(200);
      expect(await stateOf(a, first.serverId)).toMatchObject({ sharedWithOtherAccounts: false });
      expect(await stateOf(b, stranger.serverId)).toMatchObject({ sharedWithOtherAccounts: false });
    });

    it("keeps working for the other account when one deletes its server, and ends the agent with the last one", async () => {
      const [a, b] = [await registerUser(app), await registerUser(app)];
      const machineId = randomUUID();
      const first = await connectServer(a, "Shared", machineId);
      const second = await connectServer(b, "Shared too", machineId, {}, first.token);

      await http().delete(`/api/server/servers/${first.serverId}`).set(bearer(a)).expect(200);
      await report(second.token).expect(200);
      expect(await stateOf(b, second.serverId)).toMatchObject({ sharedWithOtherAccounts: false, state: "online" });

      await http().delete(`/api/server/servers/${second.serverId}`).set(bearer(b)).expect(200);
      await report(second.token).expect(401);
    });
  });

  it("walks a command through its stages, shows it as pending until the server enrolls and gives the next servers their own tag and color", async () => {
    const owner = await registerUser(app);
    const { code, connectId } = await connectCode(owner, { address: "kiranfin.example.invalid", name: "kiranfin" });
    const stage = async () => (await http().get(`/api/server/connect/${connectId}`).set(bearer(owner)).expect(200)).body as { stage: string; failReason: string | null; addressMatch: unknown; servers: unknown[] };
    const pending = async () => ((await http().get("/api/server/overview").set(bearer(owner)).expect(200)).body as { pending: { connectId: string; name: string; address: string; stage: string }[] }).pending;

    expect(await stage()).toMatchObject({ addressMatch: null, failReason: null, servers: [], stage: "open" });
    expect(await pending()).toEqual([expect.objectContaining({ address: "kiranfin.example.invalid", connectId, name: "kiranfin", stage: "open" })]);

    await http().get(`/api/agent/i/${code.replace("-", "")}`).expect(200);
    expect((await stage()).stage).toBe("started");

    const one = (await enrollWith(code, randomUUID(), "kiranfin").expect(200)).body as Enrolled;
    expect(await stage()).toMatchObject({ servers: [{ id: one.serverId, name: "kiranfin" }], stage: "enrolled" });
    expect(await pending()).toEqual([]);

    await http().post("/api/agent/report").set("Authorization", `Bearer ${one.token}`).send(agentReport({})).expect(200);
    expect((await stage()).stage).toBe("reporting");

    await enrollWith(code, randomUUID(), "second").expect(410);
    await connectServer(owner, "kiran-two");
    expect((await servers(owner)).map((entry) => [entry.name, entry.short, entry.color, entry.address])).toEqual([
      ["kiranfin", "KI", "blue", "kiranfin.example.invalid"],
      ["kiran-two", "KIR", "teal", "203.0.113.7"]
    ]);
  });

  it("replaces the command of the same name and keeps commands of other names side by side", async () => {
    const owner = await registerUser(app);
    const first = await connectCode(owner, { address: "203.0.113.7", name: "Alpha" });
    const second = await connectCode(owner, { address: "203.0.113.8", name: "alpha" });
    const other = await connectCode(owner, { address: "203.0.113.9", name: "Beta" });

    await http().get(`/api/server/connect/${first.connectId}`).set(bearer(owner)).expect(404);
    await enrollWith(first.code, randomUUID(), "x").expect(410);

    const overview = (await http().get("/api/server/overview").set(bearer(owner)).expect(200)).body as { pending: { connectId: string }[] };
    expect(overview.pending.map((entry) => entry.connectId)).toEqual([second.connectId, other.connectId]);
  });

  it("checks an address: format, DNS and private networks, without connecting anywhere", async () => {
    const check = async (address: string) => (await http().post("/api/server/connect/check").set(bearer(user)).send({ address }).expect(200)).body as object;

    expect(await check("203.0.113.7")).toEqual({ found: true, kind: "ipv4", normalized: "203.0.113.7", private: false, resolved: ["203.0.113.7"] });
    expect(await check("192.168.1.5")).toMatchObject({ found: true, private: true });
    expect(await check("localhost")).toMatchObject({ found: true, kind: "hostname", private: true });
    expect(await check("nothing-here.example.invalid")).toMatchObject({ found: false, kind: "hostname", resolved: [] });
    expect(await check("https://example.com/x")).toMatchObject({ found: false, kind: "invalid" });
    await http().post("/api/server/connect/check").send({ address: "203.0.113.7" }).expect(401);
  });

  it("refuses a command without a name or with an address that is no IP or domain", async () => {
    await http().post("/api/server/connect").set(bearer(user)).send({}).expect(400);
    await http().post("/api/server/connect").set(bearer(user)).send({ address: "203.0.113.7" }).expect(400);
    await http().post("/api/server/connect").set(bearer(user)).send({ address: "203.0.113.7", name: "   " }).expect(400);
    await http().post("/api/server/connect").set(bearer(user)).send({ address: "https://x.de/a", name: "bad" }).expect(400);
  });

  it("remembers where the install came from when it was not the entered address", async () => {
    const owner = await registerUser(app);
    const { code, connectId } = await connectCode(owner, { address: "203.0.113.7", name: "away" });

    await enrollWith(code, randomUUID(), "away").expect(200);
    const status = (await http().get(`/api/server/connect/${connectId}`).set(bearer(owner)).expect(200)).body as { addressMatch: { matches: boolean; from: string } };

    // supertest connects from loopback, so the address the user entered is not where the request came from.
    expect(status.addressMatch.matches).toBe(false);
    expect(status.addressMatch.from).toMatch(/^(127\.0\.0\.1|::1)$/);
  });

  it("shows a failed install with its reason, lets the same command run again, and ignores reports of a finished one", async () => {
    const owner = await registerUser(app);
    const { code, connectId } = await connectCode(owner, { address: "203.0.113.7", name: "broken" });
    const status = async () => (await http().get(`/api/server/connect/${connectId}`).set(bearer(owner)).expect(200)).body as { stage: string; failReason: string | null };

    await http().post("/api/agent/progress").send({ code: code.replace("-", ""), reason: "no_systemd", stage: "failed" }).expect(200);
    expect(await status()).toEqual(expect.objectContaining({ failReason: "Kein systemd gefunden", stage: "failed" }));
    expect(((await http().get("/api/server/overview").set(bearer(owner)).expect(200)).body as { pending: { stage: string }[] }).pending).toEqual([expect.objectContaining({ stage: "failed" })]);

    await http().get(`/api/agent/i/${code.replace("-", "")}`).expect(200);
    expect(await status()).toEqual({ ...(await status()), failReason: null, stage: "started" });

    await enrollWith(code, randomUUID(), "broken").expect(200);
    await http().post("/api/agent/progress").send({ code: code.replace("-", ""), reason: "no_root", stage: "failed" }).expect(200);
    expect((await status()).stage).toBe("enrolled");

    await http().post("/api/agent/progress").send({ code: "ZZZZZZZZ", reason: "no_root", stage: "failed" }).expect(200);
    await http().post("/api/agent/progress").send({ code: "ZZZZZZZZ", reason: "no_root", stage: "open" }).expect(400);
    await http().post("/api/agent/progress").send({ code: "ZZZZZZZZ", reason: "x".repeat(201), stage: "failed" }).expect(400);
  });

  it("refuses an expired command with 410 and a new command replaces the old one", async () => {
    const owner = await registerUser(app);
    const old = await connectCode(owner);
    const fresh = await connectCode(owner);
    await http().get(`/api/server/connect/${fresh.connectId}`).set(bearer(owner)).expect(200);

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
    await http().post("/api/server/connect").send({ address: "203.0.113.7", name: "x" }).expect(401);
    expect(((await http().get("/api/server/overview").set(bearer(other)).expect(200)).body as { pending: unknown[] }).pending).toEqual([]);
    expect(await servers(other)).toEqual([]);
  });

  it("adds the picked backends of a server in one call, skips ones it already monitors and refuses other accounts", async () => {
    const owner = await registerUser(app);
    const stranger = await registerUser(app);
    const { serverId } = await connectServer(owner, "bulk");
    const bulk = (who: TestUser, items: object[]) => http().post("/api/server/services/bulk").set(bearer(who)).send({ items, serverId });

    const created = (await bulk(owner, [{ kind: "http", target: "http://localhost:4100/health", name: "TT Tracker" }, { kind: "http", target: "http://localhost:4200/health", name: "Todos" }]).expect(201)).body as { name: string; source: string; serverId: string }[];
    expect(created.map((entry) => [entry.name, entry.source, entry.serverId])).toEqual([
      ["TT Tracker", "discovered", serverId],
      ["Todos", "discovered", serverId]
    ]);

    const again = (await bulk(owner, [{ kind: "http", target: "http://localhost:4100/health", name: "TT Tracker" }, { kind: "http", target: "http://localhost:4300/health", name: "New" }]).expect(201)).body as { name: string }[];
    expect(again.map((entry) => entry.name)).toEqual(["New"]);

    await bulk(owner, []).expect(400);
    await bulk(owner, Array.from({ length: 21 }, (_, index) => ({ kind: "http", target: `http://localhost:${5000 + index}/health`, name: `n${index}` }))).expect(400);
    await bulk(owner, [{ kind: "http", target: "ftp://localhost/x", name: "bad" }]).expect(400);
    await bulk(stranger, [{ kind: "http", target: "http://localhost:4400/health", name: "Planted" }]).expect(404);
    expect(((await http().get("/api/server/services").set(bearer(owner)).expect(200)).body as unknown[]).length).toBe(3);
  });

  it("monitors other kinds, checks their targets and keeps them from agents before 1.4.0", async () => {
    const owner = await registerUser(app);
    const { serverId, token } = await connectServer(owner, "kinds");
    const add = (body: object) => http().post("/api/server/services").set(bearer(owner)).send({ serverId, ...body });
    const report = (version: string, checks: object[] = []) =>
      http().post("/api/agent/report").set("Authorization", `Bearer ${token}`).send({ ...agentReport({}), checks, version }).expect(200);

    await add({ kind: "minecraft", name: "x", target: "nonsense" }).expect(400);
    await add({ kind: "docker", name: "x", target: "-rm" }).expect(400);
    await add({ kind: "http", name: "x", target: "mc.example.com:25565" }).expect(400);
    await add({ kind: "ftp", name: "x", target: "mc.example.com:25565" }).expect(400);

    const unit = (await add({ kind: "systemd", name: "Unit", options: { followRedirects: true, restartWarnPerHour: 5 }, target: "minecraft" }).expect(201)).body as { options: object };
    const minecraft = (await add({ kind: "minecraft", name: "Survival", target: "127.0.0.1:25565" }).expect(201)).body as { id: string; players24h: number[] };

    expect(unit.options).toEqual({ restartWarnPerHour: 5 });
    expect(minecraft).toMatchObject({ kind: "minecraft", options: { trackPlayers: true }, status: "unknown", target: "127.0.0.1:25565" });
    expect(minecraft.players24h).toEqual(Array.from({ length: 24 }, () => 0));

    const oldAgent = (await report("1.3.0")).body as { services: unknown[] };
    expect(oldAgent.services).toEqual([]);
    await http().post(`/api/server/services/${minecraft.id}/check`).set(bearer(owner)).expect(409);
    await http().post("/api/server/services/test").set(bearer(owner)).send({ kind: "tcp", serverId, target: "127.0.0.1:5432" }).expect(409);
    expect(((await http().get("/api/server/services").set(bearer(owner)).expect(200)).body as { reason: string }[]).map((entry) => entry.reason)).toEqual(["agent_outdated", "agent_outdated"]);

    const current = (await report("1.4.0")).body as { services: { kind: string; target: string; healthUrl: string }[] };
    expect(current.services.map((entry) => [entry.kind, entry.target, entry.healthUrl])).toEqual([
      ["systemd", "minecraft", "minecraft"],
      ["minecraft", "127.0.0.1:25565", "127.0.0.1:25565"]
    ]);

    const details = { players: { max: 20, online: 20, sample: ["Alex"] }, version: "Paper 1.20.4" };
    await report("1.4.0", [{ checkedAt: new Date().toISOString(), details, latencyMs: 12, ok: true, serviceId: minecraft.id, slow: false }]);

    const full = ((await http().get("/api/server/services").set(bearer(owner)).expect(200)).body as { id: string; status: string; warning: string; details: object; players24h: number[] }[]).find(
      (entry) => entry.id === minecraft.id
    );
    expect(full).toMatchObject({ details, status: "warning", warning: "full" });
    expect(full?.players24h[23]).toBe(20);
    expect((await http().get("/api/server/overview").set(bearer(owner)).expect(200)).body).toMatchObject({ summary: { slow: 1, total: 2 } });
  });

  it("removes a server with its backends", async () => {
    const { serverId } = await connectServer(user, "quiet");
    const server = { id: serverId };

    await request(app.getHttpServer()).delete(`/api/server/servers/${server.id}`).set(bearer(user)).expect(200);
    await request(app.getHttpServer()).get(`/api/server/servers/${server.id}/metrics?range=1h`).set(bearer(user)).expect(404);
  });
});
