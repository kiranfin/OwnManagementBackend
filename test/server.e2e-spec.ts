import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

const OWNER_EMAIL = "owner@e2e.test";

/** The owner address is in OWNER_EMAILS (see e2e-env.ts). Registering twice answers 409, so log in then. */
async function owner(app: INestApplication): Promise<TestUser> {
  const registered = await request(app.getHttpServer()).post("/api/auth/register").send({ email: OWNER_EMAIL, password: "secret-password" });
  const login = registered.status === 201 ? registered : await request(app.getHttpServer()).post("/api/auth/login").send({ email: OWNER_EMAIL, password: "secret-password" });
  const body = login.body as { accessToken: string; refreshToken: string; user: { id: string } };

  return { accessToken: body.accessToken, email: OWNER_EMAIL, id: body.user.id, refreshToken: body.refreshToken };
}

const agentReport = (stats: object) => ({ checks: [], info: { cpuCount: 4, hostname: "e2e-host", os: "Debian" }, stats, version: "1.0.0" });

describe("Server module (e2e)", () => {
  let app: INestApplication;
  let ownerUser: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    ownerUser = await owner(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it("keeps the server routes closed for other accounts, and the agent routes closed without a token", async () => {
    const user = await registerUser(app);

    await request(app.getHttpServer()).get("/api/server/overview").set(bearer(user)).expect(403);
    await request(app.getHttpServer()).post("/api/server/servers").set(bearer(user)).send({ color: "teal", name: "X", short: "X" }).expect(403);
    await request(app.getHttpServer()).post("/api/agent/report").send(agentReport({})).expect(401);
    await request(app.getHttpServer()).post("/api/agent/report").set("Authorization", "Bearer wrong").send(agentReport({})).expect(401);
    await request(app.getHttpServer()).get("/api/agent/commands").set("Authorization", "Bearer wrong").expect(401);
  });

  it("adds a server, takes the agent's report and shows the live values in the overview", async () => {
    const created = await request(app.getHttpServer())
      .post("/api/server/servers")
      .set(bearer(ownerUser))
      .send({ color: "teal", location: "Home", name: "Raspberry", provider: "Self hosted", short: "RP" })
      .expect(201);
    const { agentToken, installCommand, server } = created.body as { agentToken: string; installCommand: string; server: { id: string; agent: { state: string } } };

    expect(agentToken).toHaveLength(43);
    expect(installCommand).toBe(`curl -fsSL https://om.e2e.test/api/agent/install.sh | sudo bash -s -- ${agentToken}`);
    expect(server.agent.state).toBe("waiting");

    const answer = await request(app.getHttpServer())
      .post("/api/agent/report")
      .set("Authorization", `Bearer ${agentToken}`)
      .send(agentReport({ cpu: 12.5, disk: { freeBytes: 40, totalBytes: 100 }, load: 0.4, memory: { availableBytes: 25, totalBytes: 100 }, net: { rxBytes: 10, txBytes: 5 } }))
      .expect(200);

    expect(answer.body).toMatchObject({ checkEverySeconds: 60, services: [] });

    const overview = await request(app.getHttpServer()).get("/api/server/overview").set(bearer(ownerUser)).expect(200);
    const view = (overview.body as { servers: { id: string; live: object; agent: { state: string; version: string }; info: { hostname: string } }[]; days: unknown[] }).servers.find(
      (entry) => entry.id === server.id
    );

    expect(view).toMatchObject({
      agent: { state: "online", version: "1.0.0" },
      info: { hostname: "e2e-host" },
      live: { cpu: 12.5, diskUsed: 60, load: 0.4, memUsed: 75 }
    });
    expect((overview.body as { days: unknown[] }).days).toHaveLength(30);

    const metrics = await request(app.getHttpServer()).get(`/api/server/servers/${server.id}/metrics?range=1h`).set(bearer(ownerUser)).expect(200);
    expect(metrics.body).toMatchObject({ range: "1h", stepSeconds: 60 });
    expect((metrics.body as { series: { key: string; points: unknown[] }[] }).series.find((series) => series.key === "cpu")?.points).toHaveLength(1);
  });

  it("monitors a backend on the server and keeps a rotated token from working", async () => {
    const created = await request(app.getHttpServer())
      .post("/api/server/servers")
      .set(bearer(ownerUser))
      .send({ color: "amber", name: "Second", short: "S2" })
      .expect(201);
    const { agentToken, server } = created.body as { agentToken: string; server: { id: string } };

    const service = await request(app.getHttpServer())
      .post("/api/server/services")
      .set(bearer(ownerUser))
      .send({ healthUrl: "http://localhost:4100/health", name: "TT Tracker", serverId: server.id })
      .expect(201);
    const serviceId = (service.body as { id: string; serverId: string; status: string }).id;

    expect(service.body).toMatchObject({ serverId: server.id, status: "unknown" });

    const answer = await request(app.getHttpServer())
      .post("/api/agent/report")
      .set("Authorization", `Bearer ${agentToken}`)
      .send({ ...agentReport({}), checks: [{ checkedAt: new Date().toISOString(), ok: true, serviceId, slow: false, statusCode: 200, latencyMs: 20 }] })
      .expect(200);

    expect((answer.body as { services: { id: string }[] }).services.map((entry) => entry.id)).toEqual([serviceId]);

    const listed = await request(app.getHttpServer()).get("/api/server/services").set(bearer(ownerUser)).expect(200);
    expect((listed.body as { id: string; status: string }[]).find((entry) => entry.id === serviceId)?.status).toBe("online");

    const rotated = await request(app.getHttpServer()).post(`/api/server/servers/${server.id}/token`).set(bearer(ownerUser)).expect(200);
    expect((rotated.body as { agentToken: string }).agentToken).not.toBe(agentToken);

    await request(app.getHttpServer()).post("/api/agent/report").set("Authorization", `Bearer ${agentToken}`).send(agentReport({})).expect(401);
  });

  it("removes a server, and refuses to remove the server of the backend itself", async () => {
    const created = await request(app.getHttpServer()).post("/api/server/servers").set(bearer(ownerUser)).send({ color: "plum", name: "Quiet", short: "QT" }).expect(201);
    const { server } = created.body as { server: { id: string } };

    const servers = await request(app.getHttpServer()).get("/api/server/overview").set(bearer(ownerUser)).expect(200);
    const withSelf = (servers.body as { services: { source: string; serverId: string }[] }).services.find((entry) => entry.source === "self");
    if (withSelf) await request(app.getHttpServer()).delete(`/api/server/servers/${withSelf.serverId}`).set(bearer(ownerUser)).expect(400);

    await request(app.getHttpServer()).delete(`/api/server/servers/${server.id}`).set(bearer(ownerUser)).expect(200);
    await request(app.getHttpServer()).get(`/api/server/servers/${server.id}/metrics?range=1h`).set(bearer(ownerUser)).expect(404);
  });
});
